import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../supabaseClient';

export function useSmartStorageData(onNewPendingDevice) {
  const [data, setData] = useState({
    locations: [],
    items: [],
    tags: [],
    productLocations: [],
    transactions: [],
    visionLogs: [],
    edgeDevices: [],
    deviceStatus: [],
    deviceValidity: [],
  });
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [loadError, setLoadError] = useState(null); // failed reads are reported, never shown as an empty store

  const refreshAll = useCallback(async () => {
    try {
      const [
        locRes, itemRes, tagRes, plRes, txRes, visRes, edgeRes, dsRes, dvRes
      ] = await Promise.all([
        supabase.from('storage_location').select('*').order('location_id'),
        supabase.from('item').select('*').order('item_id'),
        supabase.from('rfid_tag').select('*').order('tag_id'),
        supabase.from('product_location').select('*'),
        supabase.from('inventory_transaction').select('*').order('timestamp', { ascending: false }).limit(100),
        supabase.from('vision_event_log').select('*').order('timestamp', { ascending: false }).limit(50),
        supabase.from('edge_device').select('*').order('device_id'),
        supabase.from('device_status').select('*').order('last_seen', { ascending: false }),
        supabase.from('device_validity').select('*'),
      ]);

      const tables = [
        'storage_location', 'item', 'rfid_tag', 'product_location',
        'inventory_transaction', 'vision_event_log', 'edge_device',
        'device_status', 'device_validity',
      ];
      const failed = [locRes, itemRes, tagRes, plRes, txRes, visRes, edgeRes, dsRes, dvRes]
        .map((res, i) => (res.error ? `${tables[i]}: ${res.error.message || res.status}` : null))
        .filter(Boolean);
      if (failed.length) console.error('Supabase reads failed:', failed);
      setLoadError(failed.length ? failed.join('; ') : null);

      setData({
        locations: locRes.data || [],
        items: itemRes.data || [],
        tags: tagRes.data || [],
        productLocations: plRes.data || [],
        transactions: txRes.data || [],
        visionLogs: visRes.data || [],
        edgeDevices: edgeRes.data || [],
        deviceStatus: dsRes.data || [],
        deviceValidity: dvRes.data || [],
      });
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      setLoadError(err?.message || 'Supabase unreachable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // refreshAll is async: every setState in it runs after `await Promise.all(...)`, never synchronously here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshAll();

    const channel = supabase
      .channel('smart-storage-hub-v2')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rfid_tag' }, refreshAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_location' }, refreshAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_transaction' }, refreshAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vision_event_log' }, refreshAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'device_status' }, refreshAll)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'device_validity' }, (payload) => {
        if (payload.new && payload.new.is_valid === false && onNewPendingDevice) {
          onNewPendingDevice(payload.new.hardware_id);
        }
        refreshAll();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'device_validity' }, refreshAll)
      .subscribe((status) => setRealtimeConnected(status === 'SUBSCRIBED'));

    return () => { supabase.removeChannel(channel); };
  }, [refreshAll, onNewPendingDevice]);

  // --- Mutations ---
  const addLocation = async (payload) => {
    const { error } = await supabase.from('storage_location').insert([payload]);
    if (!error) await refreshAll();
    return { error };
  };

  const deleteLocation = async (location_id) => {
    const { error: unlinkError } = await supabase
      .from('rfid_tag')
      .update({ location_id: null, box_label: null })
      .eq('location_id', location_id);
    if (unlinkError) return { error: unlinkError };

    const { error } = await supabase
      .from('storage_location')
      .delete()
      .eq('location_id', location_id);
    if (!error) await refreshAll();
    return { error };
  };

  const addItem = async (payload) => {
    const { error } = await supabase.from('item').insert([payload]);
    if (!error) await refreshAll();
    return { error };
  };

  const updateItem = async (item_id, updates) => {
    const { error } = await supabase
      .from('item')
      .update(updates)
      .eq('item_id', item_id);
    if (!error) await refreshAll();
    return { error };
  };

  const deleteItem = async (item_id) => {
    const { error: unlinkError } = await supabase
      .from('rfid_tag')
      .update({ item_id: null })
      .eq('item_id', item_id);
    if (unlinkError) return { error: unlinkError };

    const { error } = await supabase
      .from('item')
      .delete()
      .eq('item_id', item_id);
    if (!error) await refreshAll();
    return { error };
  };

  const bindRfidTag = async ({ tag_id, item_id, location_id, box_label }) => {
    const { error } = await supabase
      .from('rfid_tag')
      .upsert(
        [{
          tag_id,
          item_id: item_id || null,
          location_id: location_id || null,
          box_label: box_label?.trim() || null,
        }],
        { onConflict: 'tag_id' }
      );
    if (!error) await refreshAll();
    return { error };
  };

  const setDeviceValidity = async (hardware_id, is_valid, user_id) => {
    const updatePayload = { is_valid, updated_at: new Date().toISOString() };
    if (user_id !== undefined) updatePayload.user_id = user_id;

    const { error } = await supabase
      .from('device_validity')
      .update(updatePayload)
      .eq('hardware_id', hardware_id);
    if (!error) await refreshAll();
    return { error };
  };

  const updateLocationName = async (location_id, location_name) => {
    const { error } = await supabase
      .from('storage_location')
      .update({ location_name })
      .eq('location_id', location_id);
    if (!error) await refreshAll();
    return { error };
  };

  return {
    ...data,
    loading,
    loadError,
    realtimeConnected,
    refreshAll,
    addLocation,
    deleteLocation,
    updateLocationName,
    addItem,
    updateItem,
    deleteItem,
    bindRfidTag,
    setDeviceValidity,
  };
}