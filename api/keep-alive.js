import { createClient } from '@supabase/supabase-js';

// Initialize Suparel/Supabase client using Vercel environment variables
const supabase = createClient(
  process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
  process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
);

export default async function handler(req, res) {
  // Optional security check for Vercel Cron
  const authHeader = req.headers['authorization'];
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // Lightweight query to keep the Supabase database active
    const { data, error } = await supabase
      .from('storage_location')
      .select('location_id')
      .limit(1);

    if (error) throw error;

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      data,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}