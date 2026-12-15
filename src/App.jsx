import { useMemo, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Select from 'react-select';
import Swal from 'sweetalert2';
import {
  LayoutDashboard, Warehouse, Layers, Package, Activity, ShieldCheck,
  ShieldAlert, Plus, RefreshCw, Tag, X, Search, Wifi, Lock, Unlock,
  CheckCircle2, XCircle, MapPin, Box, Pencil, Trash2, Camera, UserCircle,
  ChevronLeft, ChevronRight, Filter, RotateCcw
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { useSmartStorageData } from './hooks/useSmartStorageData';
import { useVisionBridgeStatus, useRfidVerification } from './hooks/useVisionBridge';
import { useAuthSession } from './hooks/useAuthSession';
import { VisionFrame, VisionSidebarPanel } from './components/VisionFrame';
import { RfidVerificationPanel } from './components/RfidVerificationPanel';
import { AuthScreen } from './components/AuthScreen';
import { AccountProfileTab } from './components/AccountProfileTab';
import { quantityNotificationOptions } from './utils/quantityNotification';

const Toast = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 3200,
  timerProgressBar: true,
});

const selectStyles = {
  control: (base, state) => ({
    ...base,
    borderRadius: 10,
    borderColor: state.isFocused ? '#4f46e5' : '#e2e8f0',
    boxShadow: state.isFocused ? '0 0 0 3px rgba(79,70,229,0.12)' : 'none',
    padding: '2px 4px',
  }),
};

function usePagination(items, defaultPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize: (size) => {
      setPageSize(size);
      setPage(1);
    },
    totalItems,
    totalPages,
    paginatedItems,
    resetPage: () => setPage(1),
  };
}

function TablePagination({ pager, pageSizeOptions = [5, 10, 25, 50] }) {
  const { page, setPage, pageSize, setPageSize, totalItems, totalPages } = pager;
  if (totalItems === 0) return null;

  const startIdx = (page - 1) * pageSize + 1;
  const endIdx = Math.min(page * pageSize, totalItems);

  const getPageNumbers = () => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (page <= 3) return [1, 2, 3, 4, '...', totalPages];
    if (page >= totalPages - 2) return [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [1, '...', page - 1, page, page + 1, '...', totalPages];
  };

  return (
    <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 pt-3 mt-auto border-top px-1">
      <div className="d-flex align-items-center gap-2 small text-muted">
        <span>
          Showing <strong className="text-dark">{startIdx}</strong>–<strong className="text-dark">{endIdx}</strong> of <strong className="text-dark">{totalItems}</strong> entries
        </span>
        <span className="text-muted">•</span>
        <div className="d-flex align-items-center gap-1">
          <span className="text-muted">Show:</span>
          <select
            className="form-select form-select-sm shadow-none border-secondary-subtle"
            style={{ width: 72, borderRadius: 8, fontSize: 13 }}
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
          >
            {pageSizeOptions.map((sz) => (
              <option key={sz} value={sz}>{sz}</option>
            ))}
          </select>
        </div>
      </div>

      <nav aria-label="Table pagination">
        <ul className="pagination pagination-sm mb-0 gap-1">
          <li className={`page-item ${page === 1 ? 'disabled' : ''}`}>
            <button
              className="page-link d-flex align-items-center justify-content-center px-2 border border-secondary-subtle text-secondary shadow-none"
              style={{ borderRadius: 8, height: 32, minWidth: 32 }}
              onClick={() => setPage(page - 1)}
              disabled={page === 1}
            >
              <ChevronLeft size={15} />
            </button>
          </li>
          {getPageNumbers().map((num, i) =>
            num === '...' ? (
              <li key={`ellipsis-${i}`} className="page-item disabled px-1 d-flex align-items-center text-muted">
                <span className="border-0 bg-transparent small">…</span>
              </li>
            ) : (
              <li key={num} className="page-item">
                <button
                  className="page-link border fw-semibold shadow-none"
                  style={{
                    borderRadius: 8,
                    height: 32,
                    minWidth: 32,
                    fontSize: 13,
                    backgroundColor: page === num ? '#4f46e5' : '#ffffff',
                    borderColor: page === num ? '#4f46e5' : '#e2e8f0',
                    color: page === num ? '#ffffff' : '#334155',
                  }}
                  onClick={() => setPage(num)}
                >
                  {num}
                </button>
              </li>
            )
          )}
          <li className={`page-item ${page === totalPages ? 'disabled' : ''}`}>
            <button
              className="page-link d-flex align-items-center justify-content-center px-2 border border-secondary-subtle text-secondary shadow-none"
              style={{ borderRadius: 8, height: 32, minWidth: 32 }}
              onClick={() => setPage(page + 1)}
              disabled={page === totalPages}
            >
              <ChevronRight size={15} />
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

export default function App() {
  const {
    session,
    userProfile,
    loading: authLoading,
    isRecoveringPassword,
    completePasswordReset,
    cancelPasswordRecovery,
    refetchProfile,
  } = useAuthSession();

  const handleNewPendingDevice = useCallback((hardwareId) => {
    Toast.fire({
      icon: 'warning',
      title: 'New PDA Awaiting Validation',
      text: `Device ${hardwareId} checked in and is currently locked.`,
    });
  }, []);

  const store = useSmartStorageData(handleNewPendingDevice);
  useEffect(() => {
    if (session && !isRecoveringPassword && store.loadError) {
      Swal.fire({ icon: 'error', title: 'RFID data could not be loaded', text: store.loadError });
    }
  }, [session, isRecoveringPassword, store.loadError]);

  const [system, setSystem] = useState('rfid'); // 'rfid' | 'vision'
  const [visionOpened, setVisionOpened] = useState(false);
  const [visionPage, setVisionPage] = useState('dashboard'); // 'dashboard' | 'cctv' | 'settings'
  const vision = useVisionBridgeStatus(Boolean(session) && !isRecoveringPassword && system === 'vision');

  const handleVerificationAlert = useCallback((result) => {
    const options = quantityNotificationOptions(result);
    if (options) {
      Swal.fire(options);
      return;
    }
    if (['POSSIBLE_FALSE_POSITIVE', 'POSSIBLE_FALSE_NEGATIVE'].includes(result.status)) {
      Swal.fire({ icon: 'error', title: `Compartment ${result.location_id}`, text: result.message });
    }
  }, []);
  const verification = useRfidVerification(Boolean(session) && !isRecoveringPassword && system === 'rfid', handleVerificationAlert);

  const switchSystem = (next) => {
    setSystem(next);
    if (next === 'vision') setVisionOpened(true);
  };

  const [tab, setTab] = useState('dashboard');
  const [search, setSearch] = useState('');
  const [assetFilter, setAssetFilter] = useState('all'); // 'all' | 'present' | 'not_present' | 'unassigned'
  const [catalogView, setCatalogView] = useState('assets'); // 'assets' | 'skus'
  const [pdaFilter, setPdaFilter] = useState('all'); // 'all' | 'pending' | 'approved'

  const [activitySearch, setActivitySearch] = useState('');
  const [activityCategory, setActivityCategory] = useState('all'); // 'all' | 'missing' | 'normal'
  const [activityEventFilter, setActivityEventFilter] = useState('all');
  const [activityLocationFilter, setActivityLocationFilter] = useState('all');
  const [activityDateFrom, setActivityDateFrom] = useState('');
  const [activityDateTo, setActivityDateTo] = useState('');

  const [inspectedRack, setInspectedRack] = useState(null);
  const [modal, setModal] = useState(null); // 'item' | 'edit_item' | 'tag' | 'location' | 'edit_location'
  const [form, setForm] = useState({});

  const itemMap = useMemo(() => Object.fromEntries(store.items.map((i) => [i.item_id, i])), [store.items]);
  const locMap = useMemo(() => Object.fromEntries(store.locations.map((l) => [l.location_id, l])), [store.locations]);
  const tagMap = useMemo(() => Object.fromEntries(store.tags.map((t) => [t.tag_id, t])), [store.tags]);
  const validityMap = useMemo(() => Object.fromEntries(store.deviceValidity.map((d) => [d.hardware_id, d])), [store.deviceValidity]);

  const latestTxByTag = useMemo(() => {
    const map = {};
    store.transactions.forEach((tx) => {
      if (tx.tag_id && !map[tx.tag_id]) map[tx.tag_id] = tx;
    });
    return map;
  }, [store.transactions]);

  const individualAssets = useMemo(() => {
    return store.tags.map((tag) => {
      const item = tag.item_id ? itemMap[tag.item_id] : null;
      const loc = tag.location_id ? locMap[tag.location_id] : null;
      const latestTx = latestTxByTag[tag.tag_id] || null;
      const statusUpper = (tag.presence_status || '').toUpperCase();
      const isAssigned = Boolean(tag.item_id || tag.location_id || tag.box_label);

      return {
        tag_id: tag.tag_id,
        item_id: tag.item_id,
        item_name: item?.name || null,
        category: item?.category || null,
        location_id: tag.location_id,
        location_name: loc?.location_name || null,
        box_label: tag.box_label || null,
        presence_status: statusUpper || null,
        isPresent: statusUpper === 'PRESENT',
        isAssigned,
        last_event: latestTx?.event_type || null,
        last_seen: latestTx?.timestamp || null,
      };
    });
  }, [store.tags, itemMap, locMap, latestTxByTag]);

  const presentCount = useMemo(() => individualAssets.filter((a) => a.isPresent).length, [individualAssets]);
  const notPresentAssignedCount = useMemo(
    () => individualAssets.filter((a) => a.isAssigned && !a.isPresent).length,
    [individualAssets]
  );
  const unassignedCount = useMemo(() => individualAssets.filter((a) => !a.isAssigned).length, [individualAssets]);

  const scopedBoxLabels = useMemo(() => {
    const relevant = form.location_id
      ? store.tags.filter((t) => t.location_id === form.location_id)
      : store.tags;
    return [...new Set(relevant.map((t) => t.box_label).filter(Boolean))].sort();
  }, [store.tags, form.location_id]);

  const boxLabelOptions = useMemo(
    () => [
      ...scopedBoxLabels.map((lbl) => ({ value: lbl, label: lbl })),
      { value: '__NEW__', label: '+ Create new box label...' },
    ],
    [scopedBoxLabels]
  );

  const pdaFleet = useMemo(() => {
    return store.deviceStatus.map((dev) => {
      const val = validityMap[dev.hardware_id];
      return {
        ...dev,
        is_valid: val?.is_valid ?? false,
        validated_user: val?.user_id || dev.user_id || '',
        updated_at: val?.updated_at,
      };
    });
  }, [store.deviceStatus, validityMap]);

  const pendingPdaCount = useMemo(() => pdaFleet.filter((d) => !d.is_valid).length, [pdaFleet]);

  const filteredDashboardAssets = useMemo(() => {
    return individualAssets.filter((a) => {
      if (assetFilter === 'present') return a.isPresent;
      if (assetFilter === 'not_present') return a.isAssigned && !a.isPresent;
      if (assetFilter === 'unassigned') return !a.isAssigned;
      return true;
    });
  }, [individualAssets, assetFilter]);

  const filteredPdaFleet = useMemo(() => {
    return pdaFleet.filter((d) => pdaFilter === 'all' || (pdaFilter === 'pending' ? !d.is_valid : d.is_valid));
  }, [pdaFleet, pdaFilter]);

  const filteredCatalogAssets = useMemo(() => {
    const q = search.toLowerCase();
    return individualAssets.filter((a) =>
      `${a.tag_id} ${a.item_name || ''} ${a.item_id || ''} ${a.box_label || ''} ${a.location_id || ''}`.toLowerCase().includes(q)
    );
  }, [individualAssets, search]);

  const filteredSkus = useMemo(() => {
    const q = search.toLowerCase();
    return store.items.filter((i) => `${i.item_id} ${i.name} ${i.category || ''}`.toLowerCase().includes(q));
  }, [store.items, search]);

  const getDescendantLocationIds = useCallback((rootId) => {
    const normRoot = String(rootId || '').trim().toUpperCase();
    if (!normRoot) return new Set();

    const matchedIds = new Set([normRoot]);
    const queue = [normRoot];

    while (queue.length > 0) {
      const current = queue.shift();
      store.locations.forEach((loc) => {
        const locId = String(loc.location_id || '').trim().toUpperCase();
        const parentId = String(loc.parent_location_id || '').trim().toUpperCase();
        if (parentId === current && !matchedIds.has(locId)) {
          matchedIds.add(locId);
          queue.push(locId);
        }
      });
    }
    return matchedIds;
  }, [store.locations]);

  const activityEventTypes = useMemo(() => {
    return [...new Set(store.transactions.map((tx) => tx.event_type).filter(Boolean))].sort();
  }, [store.transactions]);

  const activityLocations = useMemo(() => {
    const seen = new Map();

    store.locations.forEach((l) => {
      const normId = String(l.location_id || '').trim().toUpperCase();
      if (normId && !seen.has(normId)) {
        seen.set(normId, `${String(l.location_id).trim()} — ${l.location_name}`);
      }
    });

    store.transactions.forEach((tx) => {
      const rawId = tx.location_id || (tx.tag_id ? tagMap[tx.tag_id]?.location_id : null);
      const normId = String(rawId || '').trim().toUpperCase();
      if (normId && !seen.has(normId)) {
        seen.set(normId, String(rawId).trim());
      }
    });

    return [...seen.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, label]) => ({ id, label }));
  }, [store.locations, store.transactions, tagMap]);

  const missingTxCount = useMemo(
    () => store.transactions.filter((tx) => (tx.event_type || '').toUpperCase().includes('MISSING')).length,
    [store.transactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    const fromTime = activityDateFrom ? new Date(`${activityDateFrom}T00:00:00`).getTime() : null;
    const toTime = activityDateTo ? new Date(`${activityDateTo}T23:59:59.999`).getTime() : null;
    const allowedLocationIds =
      activityLocationFilter !== 'all' ? getDescendantLocationIds(activityLocationFilter) : null;

    return store.transactions.filter((tx) => {
      const eventUpper = (tx.event_type || '').toUpperCase();
      const isMissing = eventUpper.includes('MISSING');

      if (activityCategory === 'missing' && !isMissing) return false;
      if (activityCategory === 'normal' && isMissing) return false;

      if (activityEventFilter !== 'all' && tx.event_type !== activityEventFilter) return false;

      if (allowedLocationIds) {
        const txLocId = String(
          tx.location_id || (tx.tag_id ? tagMap[tx.tag_id]?.location_id : '') || ''
        )
          .trim()
          .toUpperCase();
        if (!txLocId || !allowedLocationIds.has(txLocId)) return false;
      }

      if (fromTime || toTime) {
        const ts = tx.timestamp ? new Date(tx.timestamp).getTime() : null;
        if (!ts) return false;
        if (fromTime && ts < fromTime) return false;
        if (toTime && ts > toTime) return false;
      }

      if (q) {
        const tag = tx.tag_id ? tagMap[tx.tag_id] : null;
        const item = tag?.item_id ? itemMap[tag.item_id] : null;
        const effectiveLocId = tx.location_id || tag?.location_id;
        const loc = effectiveLocId ? locMap[effectiveLocId] : null;
        const haystack = [
          tx.tag_id,
          tx.event_type,
          effectiveLocId,
          loc?.location_name,
          tag?.box_label,
          tag?.item_id,
          item?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    store.transactions,
    activitySearch,
    activityCategory,
    activityEventFilter,
    activityLocationFilter,
    activityDateFrom,
    activityDateTo,
    getDescendantLocationIds,
    tagMap,
    itemMap,
    locMap,
  ]);

  const hasActiveActivityFilters = Boolean(
    activitySearch.trim() ||
    activityCategory !== 'all' ||
    activityEventFilter !== 'all' ||
    activityLocationFilter !== 'all' ||
    activityDateFrom ||
    activityDateTo
  );

  const dashboardAssetsPager = usePagination(filteredDashboardAssets, 10);
  const pdaPager = usePagination(filteredPdaFleet, 10);
  const catalogAssetsPager = usePagination(filteredCatalogAssets, 10);
  const skusPager = usePagination(filteredSkus, 10);
  const transactionsPager = usePagination(filteredTransactions, 10);

  const resetActivityFilters = () => {
    setActivitySearch('');
    setActivityCategory('all');
    setActivityEventFilter('all');
    setActivityLocationFilter('all');
    setActivityDateFrom('');
    setActivityDateTo('');
    transactionsPager.resetPage();
  };

  const itemOptions = useMemo(() => store.items.map((i) => ({ value: i.item_id, label: `${i.item_id} — ${i.name}` })), [store.items]);
  const locationOptions = useMemo(() => store.locations.map((l) => ({ value: l.location_id, label: `${l.location_id} — ${l.location_name} (${l.location_type})` })), [store.locations]);

  const childrenByParent = useMemo(() => {
    const map = {};
    store.locations.forEach((loc) => {
      const key = loc.parent_location_id && locMap[loc.parent_location_id] ? loc.parent_location_id : '__ROOT__';
      if (!map[key]) map[key] = [];
      map[key].push(loc);
    });
    return map;
  }, [store.locations, locMap]);

  if (authLoading) {
    return (
      <div className="d-flex justify-content-center align-items-center min-vh-100 bg-light">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (!session || isRecoveringPassword) {
    return (
      <AuthScreen
        isRecoveringPassword={isRecoveringPassword}
        onCompletePasswordReset={completePasswordReset}
        onCancelRecovery={cancelPasswordRecovery}
      />
    );
  }

  const rootLocations = childrenByParent['__ROOT__'] || [];

  const getDirectAssets = (locId) => individualAssets.filter((a) => a.location_id === locId);

  const getSubtreeAssets = (locId) => {
    const ids = new Set([locId]);
    const queue = [locId];
    while (queue.length > 0) {
      const current = queue.shift();
      (childrenByParent[current] || []).forEach((child) => {
        if (!ids.has(child.location_id)) {
          ids.add(child.location_id);
          queue.push(child.location_id);
        }
      });
    }
    return individualAssets.filter((a) => a.location_id && ids.has(a.location_id));
  };

  const groupAssetsByBox = (assets) => {
    const groups = {};
    assets.forEach((a) => {
      const key = a.box_label || 'Unboxed / Loose';
      if (!groups[key]) groups[key] = [];
      groups[key].push(a);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  };

  const handleApprovePda = async (dev) => {
    const { value: operatorId, isConfirmed } = await Swal.fire({
      title: 'Authorize Handheld PDA?',
      html: `Allow <b>${dev.hardware_id}</b> (${dev.wifi_ssid || '—'}) to access Smart Storage?`,
      input: 'text',
      inputLabel: 'Assign Operator / User ID (Optional)',
      inputValue: dev.validated_user || '',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4f46e5',
      confirmButtonText: 'Approve & Unlock PDA',
    });

    if (isConfirmed) {
      const { error } = await store.setDeviceValidity(dev.hardware_id, true, operatorId || null);
      if (error) Swal.fire('Error', error.message, 'error');
      else Toast.fire({ icon: 'success', title: `PDA ${dev.hardware_id} authorized!` });
    }
  };

  const handleRevokePda = async (dev) => {
    const result = await Swal.fire({
      title: 'Lock & Revoke PDA?',
      text: `${dev.hardware_id} will immediately lose scanning permissions.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, Lock Device',
    });

    if (result.isConfirmed) {
      const { error } = await store.setDeviceValidity(dev.hardware_id, false);
      if (error) Swal.fire('Error', error.message, 'error');
      else Toast.fire({ icon: 'info', title: `PDA ${dev.hardware_id} locked.` });
    }
  };

  const openEditItemModal = (item) => {
    setForm({
      item_id: item.item_id,
      name: item.name || '',
      category: item.category || '',
    });
    setModal('edit_item');
  };

  const handleDeleteProduct = async (item) => {
    const linkedTags = store.tags.filter((t) => t.item_id === item.item_id);

    const result = await Swal.fire({
      title: `Delete ${item.name} (${item.item_id})?`,
      html: linkedTags.length > 0
        ? `<b>${linkedTags.length}</b> RFID tag(s) currently linked to this product will become <b>unlinked</b> and free to be assigned to another product or box.`
        : 'No RFID tags are currently linked to this product. This action cannot be undone.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, Delete Product',
    });

    if (!result.isConfirmed) return;

    if (store.deleteItem) {
      const { error } = await store.deleteItem(item.item_id);
      if (error) {
        Swal.fire('Delete Failed', error.message, 'error');
        return;
      }
    } else {
      if (linkedTags.length > 0) {
        const { error: unlinkError } = await supabase
          .from('rfid_tag')
          .update({ item_id: null })
          .eq('item_id', item.item_id);
        if (unlinkError) {
          Swal.fire('Unlink Failed', unlinkError.message, 'error');
          return;
        }
      }

      const { error: deleteError } = await supabase
        .from('item')
        .delete()
        .eq('item_id', item.item_id);
      if (deleteError) {
        Swal.fire('Delete Failed', deleteError.message, 'error');
        return;
      }
    }

    if (store.refreshAll) await store.refreshAll();
    Toast.fire({
      icon: 'success',
      title: linkedTags.length > 0
        ? `Product deleted; ${linkedTags.length} tag(s) unlinked.`
        : 'Product deleted successfully.',
    });
  };

  const openEditTagModal = (asset) => {
    setForm({
      tag_id: asset.tag_id,
      item_id: asset.item_id || '',
      location_id: asset.location_id || '',
      box_label: asset.box_label || '',
      custom_box_label: '',
    });
    setModal('tag');
  };

  const openAddChildLocation = (parentId, type) => {
    setForm({
      parent_location_id: parentId || null,
      location_type: type,
    });
    setModal('location');
  };

  const openEditLocationModal = (loc) => {
    setForm({
      location_id: loc.location_id,
      location_name: loc.location_name,
      location_type: loc.location_type,
    });
    setModal('edit_location');
  };

  const handleDeleteLocation = async (loc) => {
    const hasChildren = store.locations.some((l) => l.parent_location_id === loc.location_id);
    if (hasChildren) {
      Swal.fire('Cannot Delete', `Please remove all sub-locations inside ${loc.location_name} first.`, 'warning');
      return;
    }

    const assignedTags = store.tags.filter((t) => t.location_id === loc.location_id);

    const result = await Swal.fire({
      title: `Delete ${loc.location_name}?`,
      text: assignedTags.length > 0
        ? `Warning: ${assignedTags.length} RFID tag(s) are currently assigned here. They will become unassigned.`
        : 'This action cannot be undone.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, Delete Location',
    });

    if (!result.isConfirmed) return;

    if (store.deleteLocation) {
      const { error } = await store.deleteLocation(loc.location_id);
      if (error) {
        Swal.fire('Error', error.message, 'error');
        return;
      }
    } else {
      if (assignedTags.length > 0) {
        const { error: unlinkError } = await supabase
          .from('rfid_tag')
          .update({ location_id: null, box_label: null })
          .eq('location_id', loc.location_id);
        if (unlinkError) {
          Swal.fire('Unlink Failed', unlinkError.message, 'error');
          return;
        }
      }

      const { error: deleteError } = await supabase
        .from('storage_location')
        .delete()
        .eq('location_id', loc.location_id);
      if (deleteError) {
        Swal.fire('Error', deleteError.message, 'error');
        return;
      }
      if (store.refreshAll) await store.refreshAll();
    }

    if (inspectedRack?.location_id === loc.location_id) {
      setInspectedRack(null);
    }
    Toast.fire({ icon: 'success', title: 'Location deleted successfully' });
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    let res;
    if (modal === 'item') {
      res = await store.addItem({
        item_id: (form.item_id || '').trim(),
        name: (form.name || '').trim(),
        category: (form.category || '').trim(),
      });
    } else if (modal === 'edit_item') {
      const updates = {
        name: (form.name || '').trim(),
        category: (form.category || '').trim(),
      };
      if (store.updateItem) {
        res = await store.updateItem(form.item_id, updates);
      } else {
        const { error } = await supabase
          .from('item')
          .update(updates)
          .eq('item_id', form.item_id);
        if (!error && store.refreshAll) await store.refreshAll();
        res = { error };
      }
    } else if (modal === 'tag') {
      const finalBoxLabel =
        form.box_label === '__NEW__'
          ? (form.custom_box_label || '').trim()
          : form.box_label;

      if (form.box_label === '__NEW__' && !finalBoxLabel) {
        Swal.fire('Missing Box Label', 'Please enter a name for the new box label.', 'warning');
        return;
      }

      res = await store.bindRfidTag({
        tag_id: form.tag_id,
        item_id: form.item_id,
        location_id: form.location_id,
        box_label: finalBoxLabel || null,
      });
    } else if (modal === 'location') {
      res = await store.addLocation({
        location_id: form.location_id,
        location_name: form.location_name,
        location_type: form.location_type,
        parent_location_id: form.parent_location_id || null,
      });
    } else if (modal === 'edit_location') {
      res = store.updateLocationName
        ? await store.updateLocationName(form.location_id, form.location_name)
        : await store.addLocation({
            location_id: form.location_id,
            location_name: form.location_name,
            location_type: form.location_type,
            parent_location_id: locMap[form.location_id]?.parent_location_id || null,
          });
    }

    if (res?.error) {
      Swal.fire('Action Failed', res.error.message, 'error');
    } else {
      setModal(null);
      Toast.fire({ icon: 'success', title: 'Saved successfully!' });
    }
  };

  const renderPresenceBadge = (asset) => {
    if (!asset.isAssigned) {
      return <span className="badge bg-secondary-subtle text-secondary rounded-pill px-2 py-1">Unassigned</span>;
    }
    if (asset.isPresent) {
      return (
        <span className="badge bg-success-subtle text-success rounded-pill px-2 py-1">
          <CheckCircle2 size={12} className="me-1" /> PRESENT
        </span>
      );
    }
    return (
      <span className="badge bg-danger-subtle text-danger rounded-pill px-2 py-1">
        <XCircle size={12} className="me-1" /> NOT PRESENT
      </span>
    );
  };

  const renderCompartmentCard = (comp) => {
    const directAssets = getDirectAssets(comp.location_id);
    const presentInComp = directAssets.filter((a) => a.isPresent).length;
    const missingInComp = directAssets.filter((a) => !a.isPresent).length;
    const boxes = groupAssetsByBox(directAssets);

    return (
      <div className="col-md-6 col-xl-4" key={comp.location_id}>
        <motion.div
          whileHover={{ y: -3 }}
          className="p-3 rounded-4 border bg-white h-100 d-flex flex-column shadow-sm"
          style={{ cursor: 'pointer' }}
          onClick={() => setInspectedRack(comp)}
        >
          <div className="d-flex justify-content-between align-items-center mb-2">
            <div className="d-flex align-items-center gap-1">
              <span className="badge bg-primary-subtle text-primary mono">{comp.location_id}</span>
              <button
                className="btn btn-sm btn-light border-0 p-1 text-muted ms-1 rounded-2"
                title="Edit Compartment Name"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditLocationModal(comp);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                className="btn btn-sm btn-light border-0 p-1 text-danger rounded-2"
                title="Delete Compartment"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteLocation(comp);
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
            {missingInComp > 0 ? (
              <span className="badge bg-danger-subtle text-danger rounded-pill">{missingInComp} Not Present</span>
            ) : presentInComp > 0 ? (
              <span className="badge bg-success-subtle text-success rounded-pill">{presentInComp} Present</span>
            ) : (
              <span className="badge bg-secondary-subtle text-secondary rounded-pill">Empty</span>
            )}
          </div>
          <div className="fw-bold mb-1">{comp.location_name}</div>
          <div className="small text-muted mb-3">{comp.location_type}</div>

          <div className="mb-3 flex-grow-1">
            {boxes.length > 0 ? (
              <div className="d-flex flex-wrap gap-1">
                {boxes.map(([boxName, items]) => {
                  const boxMissing = items.filter((i) => !i.isPresent).length;
                  return (
                    <span
                      key={boxName}
                      className={`badge border ${boxMissing > 0 ? 'bg-danger-subtle text-danger border-danger-subtle' : 'bg-success-subtle text-success border-success-subtle'}`}
                    >
                      <Box size={10} className="me-1" />
                      {boxName} ({items.length - boxMissing}/{items.length})
                    </span>
                  );
                })}
              </div>
            ) : (
              <span className="small text-muted">No boxes assigned.</span>
            )}
          </div>

          <div className="d-flex justify-content-between align-items-center pt-2 border-top">
            <span className="small text-muted">{boxes.length} box(es) • {directAssets.length} tag(s)</span>
            <span className="small text-primary fw-semibold">Inspect →</span>
          </div>
        </motion.div>
      </div>
    );
  };

  const navItems = [
    { id: 'dashboard', label: 'Asset Traceability', icon: LayoutDashboard, badge: notPresentAssignedCount > 0 ? `${notPresentAssignedCount} Missing` : `${presentCount} Present`, alert: notPresentAssignedCount > 0 },
    { id: 'locations', label: 'Storage Locations', icon: Warehouse, badge: `${store.locations.length} Nodes` },
    { id: 'pda-auth', label: 'PDA Auth & Fleet', icon: ShieldCheck, badge: pendingPdaCount > 0 ? `${pendingPdaCount} Pending` : `${pdaFleet.length} Devices`, alert: pendingPdaCount > 0 },
    { id: 'products', label: 'Products & RFID', icon: Package, badge: `${individualAssets.length} Tags` },
    { id: 'activity', label: 'Activity Ledger', icon: Activity, badge: 'Audit' },
    { id: 'account', label: 'Account Profile', icon: UserCircle, badge: userProfile?.username ? `@${userProfile.username}` : 'Admin' },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Layers size={20} /></div>
          <div>
            <h1>Smart Storage</h1>
            <span>HUB SYSTEM</span>
          </div>
        </div>

        <div className="system-switch" role="group" aria-label="Switch dashboard">
          <button className={system === 'rfid' ? 'active' : ''} aria-pressed={system === 'rfid'} onClick={() => switchSystem('rfid')}>
            <Tag size={15} /> RFID Hub
          </button>
          <button className={system === 'vision' ? 'active' : ''} aria-pressed={system === 'vision'} onClick={() => switchSystem('vision')}>
            <Camera size={15} /> Vision
          </button>
        </div>

        {system === 'vision' ? (
          <VisionSidebarPanel status={vision.status} onRetry={vision.retry} page={visionPage} onSelectPage={setVisionPage} />
        ) : (
        <>
        <div className="nav-label">CORE WORKSPACES</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`nav-item-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span className="d-flex align-items-center gap-2"><Icon size={17} /> {item.label}</span>
              <span className={`badge rounded-pill ${item.alert ? 'bg-danger' : tab === item.id ? 'bg-primary' : 'bg-light text-secondary'}`}>
                {item.badge}
              </span>
            </button>
          );
        })}

        <div className="mt-auto p-3 rounded-4 border bg-light">
          <div className="fw-bold text-muted mb-2" style={{ fontSize: 11 }}>LIVE TELEMETRY</div>
          <div className="d-flex justify-content-between small mb-1"><span className="text-muted">Present Tags</span><strong className="text-success">{presentCount}</strong></div>
          <div className="d-flex justify-content-between small mb-1"><span className="text-muted">Not Present</span><strong className={notPresentAssignedCount > 0 ? 'text-danger' : ''}>{notPresentAssignedCount}</strong></div>
          <div className="d-flex justify-content-between small"><span className="text-muted">Authorized PDAs</span><strong>{pdaFleet.filter((d) => d.is_valid).length} / {pdaFleet.length}</strong></div>
        </div>
        </>
        )}
      </aside>

      {visionOpened && (
        <div className="vision-wrap" hidden={system !== 'vision'}>
          <VisionFrame status={vision.status} everOnline={vision.everOnline} onRetry={vision.retry} page={visionPage} />
        </div>
      )}

      <div className="main-wrap" hidden={system !== 'rfid'}>
        <header className="topbar">
          <div className="d-flex align-items-center gap-2">
            <span className={`pulse-dot ${store.realtimeConnected ? '' : 'danger'}`} />
            <span className="fw-semibold small text-secondary">
              {store.realtimeConnected ? 'Supabase Realtime Connected' : 'Reconnecting...'}
            </span>
          </div>
          <div className="d-flex align-items-center gap-2">
            {pendingPdaCount > 0 && (
              <button className="btn btn-sm btn-danger rounded-pill px-3 fw-semibold" onClick={() => setTab('pda-auth')}>
                <ShieldAlert size={14} className="me-1" /> {pendingPdaCount} PDA Awaiting Approval
              </button>
            )}
            <button className="btn btn-sm btn-outline-secondary rounded-3" onClick={store.refreshAll}>
              <RefreshCw size={14} className="me-1" /> Sync
            </button>
          </div>
        </header>

        <main className="content">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
              {tab === 'dashboard' && (
                <>
                  <div className="mb-4">
                    <h2 className="fw-bold mb-1">Item & Box-Level RFID Traceability</h2>
                    <p className="text-muted mb-0">
                      Track every individual RFID tag by its assigned compartment, box label, and live presence status.
                    </p>
                  </div>

                  <div className="row g-3 mb-4">
                    {[
                      { label: 'Present in Storage', val: presentCount, sub: 'Verified present by RFID', badge: 'PRESENT', color: 'success' },
                      { label: 'Not Present (Assigned)', val: notPresentAssignedCount, sub: 'Assigned items missing from box', badge: 'MISSING', color: 'danger' },
                      { label: 'Unassigned Tags', val: unassignedCount, sub: 'Tags without item or box', badge: 'IDLE', color: 'secondary' },
                      { label: 'Total RFID Tags', val: individualAssets.length, sub: `Across ${store.items.length} product types`, badge: 'TRACKED', color: 'primary' },
                    ].map((kpi, idx) => (
                      <div className="col-md-3" key={kpi.label}>
                        <motion.div className="modern-card h-100" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}>
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <span className="text-uppercase fw-bold text-muted" style={{ fontSize: 11 }}>{kpi.label}</span>
                            <span className={`badge bg-${kpi.color}-subtle text-${kpi.color} rounded-pill`}>{kpi.badge}</span>
                          </div>
                          <div className="fs-2 fw-bold">{kpi.val}</div>
                          <div className="small text-muted">{kpi.sub}</div>
                        </motion.div>
                      </div>
                    ))}
                  </div>

                  <div className="row g-4 align-items-start">
                    <div className="col-lg-8">
                      <div className="modern-card h-100 d-flex flex-column">
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                          <h5 className="fw-bold mb-0">Individual Tagged Assets</h5>
                          <div className="btn-group btn-group-sm">
                            {[
                              { id: 'all', label: `All (${individualAssets.length})` },
                              { id: 'present', label: `Present (${presentCount})` },
                              { id: 'not_present', label: `Not Present (${notPresentAssignedCount})` },
                              { id: 'unassigned', label: `Unassigned (${unassignedCount})` },
                            ].map((f) => (
                              <button
                                key={f.id}
                                className={`btn ${assetFilter === f.id ? 'btn-primary' : 'btn-outline-secondary'}`}
                                onClick={() => {
                                  setAssetFilter(f.id);
                                  dashboardAssetsPager.resetPage();
                                }}
                              >
                                {f.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="table-responsive flex-grow-1">
                          <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                              <tr>
                                <th>RFID Tag EPC</th>
                                <th>Product</th>
                                <th>Location</th>
                                <th>Box Label</th>
                                <th>Presence</th>
                                <th className="text-end">Edit</th>
                              </tr>
                            </thead>
                            <tbody>
                              {dashboardAssetsPager.paginatedItems.map((asset) => (
                                <tr key={asset.tag_id}>
                                  <td className="mono fw-bold">{asset.tag_id}</td>
                                  <td>
                                    <div className="fw-semibold">{asset.item_name || <span className="text-muted">—</span>}</div>
                                    {asset.item_id && <div className="mono text-muted" style={{ fontSize: 11 }}>{asset.item_id}</div>}
                                  </td>
                                  <td>
                                    {asset.location_id ? (
                                      <span className="badge bg-light text-dark border mono">
                                        <MapPin size={11} className="me-1 text-primary" />{asset.location_id}
                                      </span>
                                    ) : <span className="text-muted small">—</span>}
                                  </td>
                                  <td>
                                    {asset.box_label ? (
                                      <span className="badge bg-primary-subtle text-primary px-2 py-1">
                                        <Box size={11} className="me-1" />{asset.box_label}
                                      </span>
                                    ) : <span className="text-muted small">—</span>}
                                  </td>
                                  <td>{renderPresenceBadge(asset)}</td>
                                  <td className="text-end">
                                    <button className="btn btn-sm btn-light border rounded-3" onClick={() => openEditTagModal(asset)}>
                                      <Pencil size={13} />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                              {filteredDashboardAssets.length === 0 && (
                                <tr><td colSpan="6" className="text-center py-4 text-muted">No RFID tags found.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        <TablePagination pager={dashboardAssetsPager} />
                      </div>
                    </div>

                    <div className="col-lg-4">
                      <div className="modern-card">
                        <h5 className="fw-bold mb-3">Recent Storage Movements</h5>
                        {store.transactions.slice(0, 6).map((tx) => (
                          <div key={tx.transaction_id} className="p-2 px-3 rounded-3 bg-light mb-2 border">
                            <div className="d-flex justify-content-between mb-1">
                              <span className={`badge ${tx.event_type?.includes('MISSING') ? 'bg-danger-subtle text-danger' : 'bg-primary-subtle text-primary'}`}>
                                {tx.event_type}
                              </span>
                              <span className="small text-muted">{new Date(tx.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <div className="mono fw-semibold">{tx.tag_id || '—'}</div>
                            <div className="small text-muted">Location: <strong>{tx.location_id || '—'}</strong></div>
                          </div>
                        ))}
                        {store.transactions.length === 0 && <div className="text-muted small">No transactions logged yet.</div>}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {tab === 'locations' && (
                <>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
                    <div>
                      <h2 className="fw-bold mb-1">Storage Locations</h2>
                      <p className="text-muted mb-0">Hierarchical view of your warehouses, racks, compartments, and boxes. Click any compartment to inspect its items.</p>
                    </div>
                    <button className="btn btn-primary rounded-3 fw-semibold" style={{ background: '#4f46e5', border: 'none' }} onClick={() => openAddChildLocation(null, 'warehouse')}>
                      <Plus size={16} className="me-1" /> Add Warehouse
                    </button>
                  </div>

                  {rootLocations.map((wh) => {
                    const whAssets = getSubtreeAssets(wh.location_id);
                    const whPresent = whAssets.filter((a) => a.isPresent).length;
                    const whMissing = whAssets.filter((a) => !a.isPresent).length;
                    const childRacks = childrenByParent[wh.location_id] || [];

                    return (
                      <div key={wh.location_id} className="modern-card mb-4">
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 pb-3 mb-3 border-bottom">
                          <div className="d-flex align-items-center gap-3">
                            <div className="p-2 rounded-3 bg-primary-subtle text-primary">
                              <Warehouse size={20} />
                            </div>
                            <div>
                              <div className="d-flex align-items-center gap-2">
                                <h4 className="fw-bold mb-0">{wh.location_name}</h4>
                                <button
                                  className="btn btn-sm btn-light border-0 p-1 text-muted ms-1 rounded-2"
                                  title="Edit Warehouse Name"
                                  onClick={() => openEditLocationModal(wh)}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  className="btn btn-sm btn-light border-0 p-1 text-danger rounded-2"
                                  title="Delete Warehouse"
                                  onClick={() => handleDeleteLocation(wh)}
                                >
                                  <Trash2 size={13} />
                                </button>
                                <span className="badge bg-light text-secondary border mono">{wh.location_id}</span>
                                <span className="badge bg-light text-muted">{wh.location_type}</span>
                              </div>
                              <div className="small text-muted mt-1">
                                <span className="text-success fw-semibold">{whPresent} Present</span> •{' '}
                                <span className={whMissing > 0 ? 'text-danger fw-semibold' : ''}>{whMissing} Not Present</span>
                              </div>
                            </div>
                          </div>
                          <button className="btn btn-sm btn-outline-primary rounded-3" onClick={() => openAddChildLocation(wh.location_id, 'rack')}>
                            <Plus size={14} className="me-1" /> Add Rack
                          </button>
                        </div>

                        {childRacks.length > 0 ? (
                          childRacks.map((rack) => {
                            const compartments = childrenByParent[rack.location_id] || [];
                            const rackAssets = getSubtreeAssets(rack.location_id);
                            const rackPresent = rackAssets.filter((a) => a.isPresent).length;
                            const rackMissing = rackAssets.filter((a) => !a.isPresent).length;

                            return (
                              <div key={rack.location_id} className="p-3 rounded-4 bg-light border mb-3">
                                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                                  <div className="d-flex align-items-center gap-2">
                                    <Layers size={17} className="text-primary" />
                                    <h6 className="fw-bold mb-0">{rack.location_name}</h6>
                                    <button
                                      className="btn btn-sm btn-light border-0 p-1 text-muted ms-1 rounded-2"
                                      title="Edit Rack Name"
                                      onClick={() => openEditLocationModal(rack)}
                                    >
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      className="btn btn-sm btn-light border-0 p-1 text-danger rounded-2"
                                      title="Delete Rack"
                                      onClick={() => handleDeleteLocation(rack)}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                    <span className="badge bg-white text-secondary border mono">{rack.location_id}</span>
                                    <span className="badge bg-white text-muted border">{rack.location_type}</span>
                                    <span className="small text-muted ms-1">
                                      ({rackPresent} Present • {rackMissing} Not Present)
                                    </span>
                                  </div>
                                  <button
                                    className="btn btn-sm btn-white bg-white border rounded-3"
                                    onClick={() => openAddChildLocation(rack.location_id, 'compartment')}
                                  >
                                    <Plus size={13} className="me-1" /> Add Compartment
                                  </button>
                                </div>

                                {compartments.length > 0 ? (
                                  <div className="row g-3">
                                    {compartments.map((comp) => renderCompartmentCard(comp))}
                                  </div>
                                ) : (
                                  <div
                                    className="p-4 rounded-4 text-center text-muted small bg-white"
                                    style={{ border: '1.5px dashed #cbd5e1' }}
                                  >
                                    No compartments added to <strong>{rack.location_name}</strong> yet. Click <strong>+ Add Compartment</strong> above.
                                  </div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-muted small">No racks added under this warehouse yet. Click <strong>+ Add Rack</strong> above.</div>
                        )}
                      </div>
                    );
                  })}

                  {rootLocations.length === 0 && (
                    <div className="modern-card text-center py-5 text-muted">
                      No storage locations registered yet. Click <strong>Add Warehouse</strong> to create your first warehouse.
                    </div>
                  )}
                </>
              )}

              {tab === 'pda-auth' && (
                <>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
                    <div>
                      <h2 className="fw-bold mb-1">PDA Authentication & Device Whitelist</h2>
                      <p className="text-muted mb-0">New handheld PDAs auto-register as locked. Approve devices here to grant scanning access.</p>
                    </div>
                    <div className="btn-group">
                      {['all', 'pending', 'approved'].map((f) => (
                        <button
                          key={f}
                          className={`btn btn-sm ${pdaFilter === f ? 'btn-primary' : 'btn-outline-secondary'} text-capitalize`}
                          onClick={() => {
                            setPdaFilter(f);
                            pdaPager.resetPage();
                          }}
                        >
                          {f} {f === 'pending' ? `(${pendingPdaCount})` : ''}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="modern-card">
                    <div className="table-responsive">
                      <table className="table table-hover align-middle mb-0">
                        <thead className="table-light">
                          <tr>
                            <th>Hardware ID</th>
                            <th>Assigned Operator</th>
                            <th>Network / MAC</th>
                            <th>Heartbeat</th>
                            <th>Auth Status</th>
                            <th className="text-end">Admin Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pdaPager.paginatedItems.map((dev) => (
                            <tr key={dev.hardware_id}>
                              <td className="mono fw-bold">{dev.hardware_id}</td>
                              <td>
                                <div className="fw-semibold">{dev.validated_user || '—'}</div>
                                <div className="small text-muted">{dev.project_name || '—'}</div>
                              </td>
                              <td>
                                <div className="small"><Wifi size={13} className="me-1 text-primary" />{dev.wifi_ssid || '—'}</div>
                                <div className="mono text-muted" style={{ fontSize: 11 }}>{dev.mac_address || '—'}</div>
                              </td>
                              <td>
                                <span className={`badge rounded-pill ${dev.status === 'ONLINE' ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                                  {dev.status}
                                </span>
                                <div className="small text-muted mt-1">{dev.last_seen ? new Date(dev.last_seen).toLocaleTimeString() : '—'}</div>
                              </td>
                              <td>
                                {dev.is_valid ? (
                                  <span className="badge bg-success-subtle text-success px-3 py-2 rounded-pill">
                                    <ShieldCheck size={13} className="me-1" /> Authorized
                                  </span>
                                ) : (
                                  <span className="badge bg-danger-subtle text-danger px-3 py-2 rounded-pill">
                                    <ShieldAlert size={13} className="me-1" /> Locked (Pending)
                                  </span>
                                )}
                              </td>
                              <td className="text-end">
                                {dev.is_valid ? (
                                  <button className="btn btn-sm btn-outline-danger rounded-3" onClick={() => handleRevokePda(dev)}>
                                    <Lock size={14} className="me-1" /> Revoke
                                  </button>
                                ) : (
                                  <button className="btn btn-sm btn-success rounded-3 fw-semibold" onClick={() => handleApprovePda(dev)}>
                                    <Unlock size={14} className="me-1" /> Approve PDA
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                          {filteredPdaFleet.length === 0 && (
                            <tr><td colSpan="6" className="text-center py-4 text-muted">No handheld PDAs found.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <TablePagination pager={pdaPager} />
                  </div>
                </>
              )}

              {tab === 'products' && (
                <>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
                    <div>
                      <h2 className="fw-bold mb-1">RFID Assets & Product Catalog</h2>
                      <p className="text-muted mb-0">Each RFID tag is tracked individually with its assigned location, box label, and presence status.</p>
                    </div>
                    <div className="d-flex gap-2">
                      <button className="btn btn-white border bg-white rounded-3 fw-semibold" onClick={() => { setForm({}); setModal('tag'); }}>
                        <Tag size={15} className="me-1" /> Bind RFID Tag
                      </button>
                      <button className="btn btn-primary rounded-3 fw-semibold" style={{ background: '#4f46e5', border: 'none' }} onClick={() => { setForm({}); setModal('item'); }}>
                        <Plus size={16} className="me-1" /> Register Product
                      </button>
                    </div>
                  </div>

                  <div className="modern-card">
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                      <div className="btn-group btn-group-sm">
                        <button className={`btn ${catalogView === 'assets' ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setCatalogView('assets')}>
                          Individual RFID Tags ({individualAssets.length})
                        </button>
                        <button className={`btn ${catalogView === 'skus' ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setCatalogView('skus')}>
                          Product Catalog / SKUs ({store.items.length})
                        </button>
                      </div>
                      <div className="input-group input-group-sm" style={{ maxWidth: 320 }}>
                        <span className="input-group-text bg-white"><Search size={14} /></span>
                        <input
                          className="form-control"
                          placeholder="Search tag, box, SKU, or location..."
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            catalogAssetsPager.resetPage();
                            skusPager.resetPage();
                          }}
                        />
                      </div>
                    </div>

                    {catalogView === 'assets' ? (
                      <>
                        <div className="table-responsive">
                          <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                              <tr><th>RFID Tag EPC</th><th>Product</th><th>Location</th><th>Box Label</th><th>Presence</th><th className="text-end">Edit</th></tr>
                            </thead>
                            <tbody>
                              {catalogAssetsPager.paginatedItems.map((asset) => (
                                <tr key={asset.tag_id}>
                                  <td className="mono fw-bold">{asset.tag_id}</td>
                                  <td>
                                    <div className="fw-semibold">{asset.item_name || <span className="text-muted">—</span>}</div>
                                    {asset.item_id && <div className="mono text-muted" style={{ fontSize: 11 }}>{asset.item_id}</div>}
                                  </td>
                                  <td className="mono">{asset.location_id || '—'}</td>
                                  <td>
                                    {asset.box_label ? (
                                      <span className="badge bg-primary-subtle text-primary"><Box size={11} className="me-1" />{asset.box_label}</span>
                                    ) : <span className="text-muted">—</span>}
                                  </td>
                                  <td>{renderPresenceBadge(asset)}</td>
                                  <td className="text-end">
                                    <button className="btn btn-sm btn-light border rounded-3" onClick={() => openEditTagModal(asset)}>
                                      <Pencil size={13} />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                              {filteredCatalogAssets.length === 0 && (
                                <tr><td colSpan="6" className="text-center py-4 text-muted">No matching RFID tags found.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        <TablePagination pager={catalogAssetsPager} />
                      </>
                    ) : (
                      <>
                        <div className="table-responsive">
                          <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                              <tr>
                                <th>Item ID</th>
                                <th>Product Name</th>
                                <th>Category</th>
                                <th>Tagged Units</th>
                                <th>Present / Total</th>
                                <th className="text-end">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {skusPager.paginatedItems.map((item) => {
                                const matching = individualAssets.filter((a) => a.item_id === item.item_id);
                                const present = matching.filter((a) => a.isPresent).length;
                                return (
                                  <tr key={item.item_id}>
                                    <td className="mono fw-bold">{item.item_id}</td>
                                    <td>{item.name}</td>
                                    <td><span className="badge bg-primary-subtle text-primary">{item.category}</span></td>
                                    <td>{matching.length} tag(s)</td>
                                    <td><strong>{present} / {matching.length}</strong></td>
                                    <td className="text-end">
                                      <div className="d-inline-flex gap-1">
                                        <button
                                          className="btn btn-sm btn-light border rounded-3"
                                          title={`Edit ${item.name}`}
                                          onClick={() => openEditItemModal(item)}
                                        >
                                          <Pencil size={13} />
                                        </button>
                                        <button
                                          className="btn btn-sm btn-light border text-danger rounded-3"
                                          title={`Delete ${item.name}`}
                                          onClick={() => handleDeleteProduct(item)}
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                              {filteredSkus.length === 0 && (
                                <tr><td colSpan="6" className="text-center py-4 text-muted">No matching product SKUs found.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        <TablePagination pager={skusPager} />
                      </>
                    )}
                  </div>
                </>
              )}

              {tab === 'activity' && (
                <>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
                    <div>
                      <h2 className="fw-bold mb-1">Activity Ledger</h2>
                      <p className="text-muted mb-0">Live RFID audit trail of inventory movements.</p>
                    </div>
                    <div className="btn-group btn-group-sm">
                      {[
                        { id: 'all', label: `All Events (${store.transactions.length})` },
                        { id: 'normal', label: `Standard (${store.transactions.length - missingTxCount})` },
                        { id: 'missing', label: `Missing Alerts (${missingTxCount})` },
                      ].map((pill) => (
                        <button
                          key={pill.id}
                          className={`btn ${activityCategory === pill.id ? 'btn-primary' : 'btn-outline-secondary'}`}
                          onClick={() => {
                            setActivityCategory(pill.id);
                            transactionsPager.resetPage();
                          }}
                        >
                          {pill.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="modern-card">
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                      <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
                        Inventory Transactions
                        <span className="badge bg-light text-secondary border fw-normal">
                          {filteredTransactions.length} of {store.transactions.length}
                        </span>
                      </h5>
                      {hasActiveActivityFilters && (
                        <button
                          className="btn btn-sm btn-outline-secondary rounded-3 d-flex align-items-center gap-1"
                          onClick={resetActivityFilters}
                        >
                          <RotateCcw size={13} /> Reset Filters
                        </button>
                      )}
                    </div>

                    <div className="row g-2 mb-3 p-3 rounded-4 bg-light border">
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-muted mb-1">Search Tag, Product, or Box</label>
                        <div className="input-group input-group-sm">
                          <span className="input-group-text bg-white"><Search size={14} /></span>
                          <input
                            className="form-control bg-white"
                            placeholder="EPC, item name, box label..."
                            value={activitySearch}
                            onChange={(e) => {
                              setActivitySearch(e.target.value);
                              transactionsPager.resetPage();
                            }}
                          />
                          {activitySearch && (
                            <button
                              type="button"
                              className="btn btn-outline-secondary bg-white border-start-0"
                              onClick={() => {
                                setActivitySearch('');
                                transactionsPager.resetPage();
                              }}
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="col-sm-6 col-md-2">
                        <label className="form-label small fw-semibold text-muted mb-1">
                          <Filter size={11} className="me-1" />Event Type
                        </label>
                        <select
                          className="form-select form-select-sm bg-white"
                          value={activityEventFilter}
                          onChange={(e) => {
                            setActivityEventFilter(e.target.value);
                            transactionsPager.resetPage();
                          }}
                        >
                          <option value="all">All Event Types</option>
                          {activityEventTypes.map((ev) => (
                            <option key={ev} value={ev}>{ev}</option>
                          ))}
                        </select>
                      </div>

                      <div className="col-sm-6 col-md-2">
                        <label className="form-label small fw-semibold text-muted mb-1">
                          <MapPin size={11} className="me-1" />Location
                        </label>
                        <select
                          className="form-select form-select-sm bg-white"
                          value={activityLocationFilter}
                          onChange={(e) => {
                            setActivityLocationFilter(e.target.value);
                            transactionsPager.resetPage();
                          }}
                        >
                          <option value="all">All Locations</option>
                          {activityLocations.map((loc) => (
                            <option key={loc.id} value={loc.id}>{loc.label}</option>
                          ))}
                        </select>
                      </div>

                      <div className="col-6 col-md-2">
                        <label className="form-label small fw-semibold text-muted mb-1">From Date</label>
                        <input
                          type="date"
                          className="form-control form-control-sm bg-white"
                          value={activityDateFrom}
                          onChange={(e) => {
                            setActivityDateFrom(e.target.value);
                            transactionsPager.resetPage();
                          }}
                        />
                      </div>

                      <div className="col-6 col-md-2">
                        <label className="form-label small fw-semibold text-muted mb-1">To Date</label>
                        <input
                          type="date"
                          className="form-control form-control-sm bg-white"
                          value={activityDateTo}
                          onChange={(e) => {
                            setActivityDateTo(e.target.value);
                            transactionsPager.resetPage();
                          }}
                        />
                      </div>
                    </div>

                    <div className="table-responsive">
                      <table className="table table-hover align-middle mb-0">
                        <thead className="table-light">
                          <tr>
                            <th>Timestamp</th>
                            <th>Action</th>
                            <th>Location</th>
                            <th>RFID Tag</th>
                            <th>Product / Box</th>
                          </tr>
                        </thead>
                        <tbody>
                          {transactionsPager.paginatedItems.map((tx) => {
                            const tag = tx.tag_id ? tagMap[tx.tag_id] : null;
                            const item = tag?.item_id ? itemMap[tag.item_id] : null;
                            const effectiveLocId = tx.location_id || tag?.location_id;
                            const loc = effectiveLocId ? locMap[effectiveLocId] : null;
                            return (
                              <tr key={tx.transaction_id}>
                                <td>{new Date(tx.timestamp).toLocaleString()}</td>
                                <td>
                                  <span className={`badge ${tx.event_type?.includes('MISSING') ? 'bg-danger-subtle text-danger' : 'bg-primary-subtle text-primary'}`}>
                                    {tx.event_type}
                                  </span>
                                </td>
                                <td>
                                  {effectiveLocId ? (
                                    <div>
                                      <span className="mono fw-semibold">{effectiveLocId}</span>
                                      {loc?.location_name && (
                                        <div className="small text-muted">{loc.location_name}</div>
                                      )}
                                    </div>
                                  ) : '—'}
                                </td>
                                <td className="mono">{tx.tag_id || '—'}</td>
                                <td>
                                  {item || tag?.box_label ? (
                                    <div className="d-flex flex-column gap-1">
                                      {item && <span className="fw-semibold small">{item.name}</span>}
                                      {tag?.box_label && (
                                        <span className="badge bg-primary-subtle text-primary align-self-start">
                                          <Box size={10} className="me-1" />{tag.box_label}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-muted small">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                          {filteredTransactions.length === 0 && (
                            <tr>
                              <td colSpan="5" className="text-center py-4 text-muted">
                                {hasActiveActivityFilters
                                  ? 'No inventory transactions match your current filters.'
                                  : 'No inventory transactions recorded yet.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <TablePagination pager={transactionsPager} />
                  </div>
                </>
              )}

              {tab === 'account' && (
                <AccountProfileTab
                  session={session}
                  userProfile={userProfile}
                  refetchProfile={refetchProfile}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <AnimatePresence>
        {inspectedRack && (
          <motion.div
            className="modal-backdrop-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setInspectedRack(null)}
          >
            <motion.div
              className="modern-card"
              style={{ width: '100%', maxWidth: 580, maxHeight: '85vh', overflowY: 'auto' }}
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                  <h4 className="fw-bold mb-0">{inspectedRack.location_name}</h4>
                  <span className="mono text-muted">{inspectedRack.location_id} • {inspectedRack.location_type}</span>
                </div>
                <button className="btn btn-sm btn-light rounded-circle" onClick={() => setInspectedRack(null)}>
                  <X size={18} />
                </button>
              </div>

              {inspectedRack.location_type === 'compartment' && (
                <RfidVerificationPanel verification={verification} locationId={inspectedRack.location_id} />
              )}

              {groupAssetsByBox(getSubtreeAssets(inspectedRack.location_id)).map(([boxName, assets]) => {
                const presentInBox = assets.filter((a) => a.isPresent).length;
                return (
                  <div key={boxName} className="p-3 rounded-4 border mb-3 bg-light">
                    <div className="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                      <div className="fw-bold d-flex align-items-center gap-2">
                        <Box size={16} className="text-primary" /> {boxName}
                      </div>
                      <span className={`badge rounded-pill ${presentInBox === assets.length ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}>
                        {presentInBox} / {assets.length} Present
                      </span>
                    </div>
                    {assets.map((asset) => (
                      <div key={asset.tag_id} className="d-flex justify-content-between align-items-center py-2 border-bottom">
                        <div>
                          <div className="fw-semibold">{asset.item_name || asset.item_id || 'Unassigned'}</div>
                          <div className="mono text-muted" style={{ fontSize: 11 }}>
                            {asset.tag_id} • Slot: {asset.location_id}
                          </div>
                        </div>
                        <div className="d-flex align-items-center gap-2">
                          {renderPresenceBadge(asset)}
                          <button className="btn btn-sm btn-white border rounded-3" onClick={() => { setInspectedRack(null); openEditTagModal(asset); }}>
                            <Pencil size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}

              {getSubtreeAssets(inspectedRack.location_id).length === 0 && (
                <div className="text-muted small">No tagged assets assigned to this location.</div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {modal && (
          <motion.div
            className="modal-backdrop-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setModal(null)}
          >
            <motion.form
              className="modern-card"
              style={{ width: '100%', maxWidth: 480 }}
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleModalSubmit}
            >
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="fw-bold mb-0">
                  {modal === 'item' && 'Register New Product Type'}
                  {modal === 'edit_item' && 'Edit Product Details'}
                  {modal === 'tag' && 'Bind / Update RFID Tag'}
                  {modal === 'location' && `Add ${form.location_type ? form.location_type.charAt(0).toUpperCase() + form.location_type.slice(1) : 'Location'}`}
                  {modal === 'edit_location' && `Edit ${form.location_type ? form.location_type.charAt(0).toUpperCase() + form.location_type.slice(1) : 'Location'} Name`}
                </h5>
                <button type="button" className="btn btn-sm btn-light rounded-circle" onClick={() => setModal(null)}>
                  <X size={16} />
                </button>
              </div>

              {modal === 'item' && (
                <>
                  <div className="mb-3"><label className="form-label fw-semibold small">Item ID (SKU)</label><input className="form-control" required value={form.item_id || ''} onChange={(e) => setForm({ ...form, item_id: e.target.value })} /></div>
                  <div className="mb-3"><label className="form-label fw-semibold small">Product Name</label><input className="form-control" required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                  <div className="mb-3"><label className="form-label fw-semibold small">Category</label><input className="form-control" required value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
                </>
              )}

              {modal === 'edit_item' && (
                <>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Item ID (SKU)</label>
                    <input className="form-control mono bg-light text-muted" readOnly value={form.item_id || ''} />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Product Name</label>
                    <input
                      className="form-control"
                      required
                      autoFocus
                      value={form.name || ''}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Category</label>
                    <input
                      className="form-control"
                      required
                      value={form.category || ''}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    />
                  </div>
                </>
              )}

              {modal === 'tag' && (
                <>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">RFID Tag EPC</label>
                    <input className="form-control mono" required value={form.tag_id || ''} onChange={(e) => setForm({ ...form, tag_id: e.target.value })} />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Product Type</label>
                    <Select
                      styles={selectStyles}
                      isClearable
                      options={itemOptions}
                      value={itemOptions.find((o) => o.value === form.item_id) || null}
                      placeholder="Search SKU or product name..."
                      onChange={(opt) => setForm({ ...form, item_id: opt?.value || '' })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Assigned Location</label>
                    <Select
                      styles={selectStyles}
                      isClearable
                      options={locationOptions}
                      value={locationOptions.find((o) => o.value === form.location_id) || null}
                      placeholder="Search rack or compartment..."
                      onChange={(opt) => setForm({ ...form, location_id: opt?.value || '', box_label: '', custom_box_label: '' })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Box Label</label>
                    <Select
                      styles={selectStyles}
                      isClearable
                      options={boxLabelOptions}
                      value={boxLabelOptions.find((o) => o.value === form.box_label) || null}
                      placeholder="No box (unboxed / loose) — or search..."
                      onChange={(opt) => setForm({ ...form, box_label: opt?.value || '', custom_box_label: '' })}
                    />
                  </div>
                  {form.box_label === '__NEW__' && (
                    <div className="mb-3">
                      <label className="form-label fw-semibold small">New Box Label Name</label>
                      <input
                        className="form-control"
                        required
                        autoFocus
                        placeholder="e.g. Box 3"
                        value={form.custom_box_label || ''}
                        onChange={(e) => setForm({ ...form, custom_box_label: e.target.value })}
                      />
                    </div>
                  )}
                </>
              )}

              {modal === 'location' && (
                <>
                  <div className="mb-3"><label className="form-label fw-semibold small">Location ID</label><input className="form-control mono" required value={form.location_id || ''} onChange={(e) => setForm({ ...form, location_id: e.target.value })} /></div>
                  <div className="mb-3"><label className="form-label fw-semibold small">Location Name</label><input className="form-control" required value={form.location_name || ''} onChange={(e) => setForm({ ...form, location_name: e.target.value })} /></div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Type</label>
                    <input
                      className="form-control bg-light text-muted"
                      readOnly
                      value={form.location_type || ''}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Parent Location</label>
                    <Select
                      styles={selectStyles}
                      isClearable
                      options={locationOptions}
                      value={locationOptions.find((o) => o.value === form.parent_location_id) || null}
                      placeholder="Search parent location..."
                      onChange={(opt) => setForm({ ...form, parent_location_id: opt?.value || null })}
                    />
                  </div>
                </>
              )}

              {modal === 'edit_location' && (
                <>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Location ID</label>
                    <input className="form-control mono bg-light text-muted" readOnly value={form.location_id || ''} />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Location Name</label>
                    <input
                      className="form-control"
                      required
                      autoFocus
                      value={form.location_name || ''}
                      onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold small">Type</label>
                    <input className="form-control bg-light text-muted" readOnly value={form.location_type || ''} />
                  </div>
                </>
              )}

              <div className="d-flex justify-content-end gap-2 mt-4">
                <button type="button" className="btn btn-light" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ background: '#4f46e5', border: 'none' }}>Save Changes</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}