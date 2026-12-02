
BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1. Remove existing Smart Storage objects (current and legacy versions).
DROP TABLE IF EXISTS
  public.inventory_reconciliations,
  public.inventory_operators,
  public.inventory_accepted_events,
  public.esp32_reference_samples,
  public.comparison_logs,
  public.esp32_cameras,
  public.cctv_cameras,
  public.camera_shelves,
  public.compartments
CASCADE;
DO $$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('inventory_slots_total','commit_inventory_observation',
      'operator_reconciliation_context','reconcile_inventory','strip_base64_compartments',
      'strip_base64_comparison_logs')
    -- set_updated_at is deliberately NOT dropped: it is a common generic name in other
    -- projects' schemas, and dropping it with CASCADE would remove their triggers.
  LOOP
    EXECUTE format('DROP FUNCTION %s CASCADE', fn);
  END LOOP;
END $$;

-- 2. Tables.
CREATE TABLE public.compartments (
  shelf_id varchar(50) PRIMARY KEY,
  CONSTRAINT compartments_key_valid CHECK (length(shelf_id)>0 AND shelf_id=btrim(shelf_id))
);
COMMENT ON TABLE public.compartments IS 'Smart Storage shelf identity registry; no inventory';
CREATE TABLE public.esp32_cameras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id varchar(100) NOT NULL UNIQUE CHECK (length(btrim(device_id))>0),
  camera_name varchar(100) NOT NULL CHECK (length(btrim(camera_name))>0),
  rack_id varchar(50) NOT NULL DEFAULT 'RACK_01',
  shelf_id varchar(50) NOT NULL,
  angle_index smallint NOT NULL,
  ip_address inet,
  CONSTRAINT fk_esp32_camera_shelf_identity FOREIGN KEY (shelf_id)
    REFERENCES public.compartments(shelf_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT uq_esp32_camera_shelf_angle UNIQUE (shelf_id,angle_index),
  CONSTRAINT chk_esp32_angle CHECK (angle_index IN (1,2))
);
CREATE TABLE public.cctv_cameras (
  cctv_id varchar(50) PRIMARY KEY CHECK (length(btrim(cctv_id))>0),
  camera_name varchar(100) NOT NULL CHECK (length(btrim(camera_name))>0),
  rack_id varchar(50) NOT NULL DEFAULT 'RACK_01',
  ip_address inet,
  rtsp_url text NOT NULL CHECK (length(btrim(rtsp_url))>0),
  camera_role varchar(30) NOT NULL DEFAULT 'GRID_6_ROI',
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT chk_cctv_camera_role CHECK (camera_role IN ('GRID_6_ROI','SIDE_PRESENCE'))
);
-- PK/UNIQUE indexes cover device-id/shelf/angle/CCTV-id queries. No redundant
-- small-table boolean/rack indexes. Shelf identity is configuration, not stock.

-- 3. Seed data. Names, device IDs and addresses match the dashboard's fixed slots
-- (esp32_camera_manager.js); edit IPs in the dashboard if your network differs.
INSERT INTO public.compartments(shelf_id) VALUES
  ('SHELF_R1_C1'),('SHELF_R1_C2'),('SHELF_R1_C3');
INSERT INTO public.esp32_cameras(device_id,camera_name,rack_id,shelf_id,angle_index,ip_address) VALUES
  ('ESP32_R1_C1_CAM1','R1-C1 Back Angle (CAM 1)', 'RACK_01','SHELF_R1_C1',1,'192.168.0.201'),
  ('ESP32_R1_C1_CAM2','R1-C1 Front Angle (CAM 2)','RACK_01','SHELF_R1_C1',2,'192.168.0.202'),
  ('ESP32_R1_C2_CAM1','R1-C2 Back Angle (CAM 3)', 'RACK_01','SHELF_R1_C2',1,'192.168.0.203'),
  ('ESP32_R1_C2_CAM2','R1-C2 Front Angle (CAM 4)','RACK_01','SHELF_R1_C2',2,'192.168.0.204'),
  ('ESP32_R1_C3_CAM1','R1-C3 Back Angle (CAM 5)', 'RACK_01','SHELF_R1_C3',1,'192.168.0.205'),
  ('ESP32_R1_C3_CAM2','R1-C3 Front Angle (CAM 6)','RACK_01','SHELF_R1_C3',2,'192.168.0.206');

-- 4. Access.
ALTER TABLE public.compartments DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.esp32_cameras DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.cctv_cameras DISABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.compartments,public.esp32_cameras,public.cctv_cameras FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA public TO authenticated,service_role;
GRANT SELECT ON public.compartments TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.esp32_cameras,public.cctv_cameras TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.compartments,public.esp32_cameras,public.cctv_cameras TO service_role;
COMMIT;
