-- ============================================
-- Prevent members from granting themselves the admin role
-- ============================================
-- "Users can update their own profile" and "Users can insert their own profile"
-- do not restrict columns, so a signed-in member could set role = 'admin' through
-- the API. is_admin() guards every admin policy, including event registrations.
-- The SQL editor and service role (no auth.uid()) can still assign roles.

CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.role, 'user') <> 'user' THEN
      RAISE EXCEPTION 'Only an administrator can assign roles.';
    END IF;
  ELSIF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only an administrator can assign roles.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_profile_role ON public.profiles;
CREATE TRIGGER protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();
