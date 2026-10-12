import React, { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

export default function App() {
  const [compartments, setCompartments] = useState({ 'COMP-A': [], 'COMP-B': [] });
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Load stock and latest movements from Supabase
  const loadData = async () => {
    setLoading(true);

    try {
      // 1. Fetch product_location joined with item
      const { data: stockData, error: stockErr } = await supabase
        .from('product_location')
        .select(`
          location_id,
          quantity,
          item:item_id (
            item_id,
            name,
            category
          )
        `);

      if (stockErr) {
        console.error('Error fetching stock:', stockErr);
      }

      // 2. Fetch active RFID tags to map them locally
      const { data: tagData, error: tagErr } = await supabase
        .from('rfid_tag')
        .select('tag_id, item_id');

      if (tagErr) {
        console.error('Error fetching tags:', tagErr);
      }

      // Create a quick lookup map: item_id -> tag_id
      const tagMap = {};
      tagData?.forEach((t) => {
        tagMap[t.item_id] = t.tag_id;
      });

      // Group into Compartment A and B
      const grouped = { 'COMP-A': [], 'COMP-B': [] };

      stockData?.forEach((row) => {
        if (grouped[row.location_id] && row.item) {
          grouped[row.location_id].push({
            item_id: row.item.item_id,
            name: row.item.name,
            category: row.item.category,
            tag_id: tagMap[row.item.item_id] || 'NO_TAG',
          });
        }
      });

      setCompartments(grouped);

      // 3. Fetch recent transactions
      const { data: txData, error: txErr } = await supabase
        .from('inventory_transaction')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(10);

      if (txErr) console.error('Error fetching transactions:', txErr);
      if (txData) setTransactions(txData);

    } catch (err) {
      console.error('Unexpected error loading data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Listen for realtime database changes
    const channel = supabase
      .channel('inventory-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_location' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'inventory_transaction' }, (payload) => {
        setTransactions((prev) => [payload.new, ...prev.slice(0, 9)]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div style={{ maxWidth: '900px', margin: '30px auto', fontFamily: 'Arial, sans-serif', padding: '0 20px' }}>
      <header style={{ borderBottom: '2px solid #ccc', paddingBottom: '10px', marginBottom: '20px' }}>
        <h1 style={{ margin: '0 0 6px 0' }}>Smart Storage Dashboard</h1>
        <p style={{ margin: 0, color: '#555' }}>Rack-01 Stock & RFID Movement Status</p>
      </header>

      {loading && <p>Loading data...</p>}

      {/* Compartment Stock Overview */}
      <div style={{ display: 'flex', gap: '20px', marginBottom: '30px' }}>
        {/* Compartment A Card */}
        <div style={{ flex: 1, border: '1px solid #ddd', borderRadius: '6px', padding: '16px', backgroundColor: '#f9f9f9' }}>
          <h2 style={{ marginTop: 0, borderBottom: '1px solid #eee', paddingBottom: '8px' }}>
            Compartment A
          </h2>
          <p style={{ fontSize: '20px', fontWeight: 'bold', color: '#0066cc' }}>
            {compartments['COMP-A'].length} / 6 Boxes
          </p>
          <ul style={{ paddingLeft: '20px', lineHeight: '1.6' }}>
            {compartments['COMP-A'].map((item) => (
              <li key={item.item_id}>
                <strong>{item.name}</strong>
                <br />
                <small style={{ color: '#666', fontFamily: 'monospace' }}>
                  Tag: {item.rfid_tag?.[0]?.tag_id}
                </small>
              </li>
            ))}
            {compartments['COMP-A'].length === 0 && <li>No boxes inside.</li>}
          </ul>
        </div>

        {/* Compartment B Card */}
        <div style={{ flex: 1, border: '1px solid #ddd', borderRadius: '6px', padding: '16px', backgroundColor: '#f9f9f9' }}>
          <h2 style={{ marginTop: 0, borderBottom: '1px solid #eee', paddingBottom: '8px' }}>
            Compartment B
          </h2>
          <p style={{ fontSize: '20px', fontWeight: 'bold', color: '#008844' }}>
            {compartments['COMP-B'].length} / 6 Boxes
          </p>
          <ul style={{ paddingLeft: '20px', lineHeight: '1.6' }}>
            {compartments['COMP-B'].map((item) => (
              <li key={item.item_id}>
                <strong>{item.name}</strong>
                <br />
                <small style={{ color: '#666', fontFamily: 'monospace' }}>
                  Tag: {item.rfid_tag?.[0]?.tag_id}
                </small>
              </li>
            ))}
            {compartments['COMP-B'].length === 0 && <li>No boxes inside.</li>}
          </ul>
        </div>
      </div>

      {/* Movement Ledger Table */}
      <div>
        <h2>Recent Inventory Movements</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '10px' }}>
          <thead>
            <tr style={{ backgroundColor: '#eee', textAlign: 'left' }}>
              <th style={{ padding: '8px', border: '1px solid #ddd' }}>Time</th>
              <th style={{ padding: '8px', border: '1px solid #ddd' }}>Action</th>
              <th style={{ padding: '8px', border: '1px solid #ddd' }}>Location</th>
              <th style={{ padding: '8px', border: '1px solid #ddd' }}>RFID Tag EPC</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.transaction_id}>
                <td style={{ padding: '8px', border: '1px solid #ddd' }}>
                  {new Date(tx.timestamp).toLocaleTimeString()}
                </td>
                <td style={{ padding: '8px', border: '1px solid #ddd', fontWeight: 'bold' }}>
                  {tx.event_type}
                </td>
                <td style={{ padding: '8px', border: '1px solid #ddd' }}>
                  {tx.location_id}
                </td>
                <td style={{ padding: '8px', border: '1px solid #ddd', fontFamily: 'monospace' }}>
                  {tx.tag_id}
                </td>
              </tr>
            ))}
            {transactions.length === 0 && (
              <tr>
                <td colSpan="4" style={{ padding: '12px', textAlign: 'center', border: '1px solid #ddd' }}>
                  No transaction records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}