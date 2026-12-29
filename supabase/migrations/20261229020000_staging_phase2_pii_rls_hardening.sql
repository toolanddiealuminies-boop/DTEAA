-- Phase 2: Column-Level Privacy RPC, Base-Table Lockdown & RLS Role Scoping
-- 1. Drop all direct verified-peer SELECT policies on the 6 member/PII tables
-- 2. Create public.get_verified_alumni_directory() enforcing strict column-level privacy
--    (email, phone, location, company, and open-to-work independently gated;
--     company work city/state/country also respect show_location;
--     dob, blood_group, alt_email, telephone, pincode, permanent address excluded)
-- 3. Scope all remaining Admin and Own-User policies from PUBLIC to authenticated
-- 4. Preserve public (anon + authenticated) SELECT on active events & executive_committee
-- 5. Revoke PUBLIC and anon EXECUTE on public.is_admin() and public.is_verified()

BEGIN;

-- 1. Remove direct verified-peer table access on member/PII tables
DROP POLICY IF EXISTS "Verified users can view other verified profiles" ON public.profiles;
DROP POLICY IF EXISTS "Verified users can view other verified personal details" ON public.personal_details;
DROP POLICY IF EXISTS "Verified users can view other verified contact details" ON public.contact_details;
DROP POLICY IF EXISTS "Verified users can view other verified employee experiences" ON public.employee_experiences;
DROP POLICY IF EXISTS "Verified users can view other verified entrepreneur experiences" ON public.entrepreneur_experiences;
DROP POLICY IF EXISTS "Verified users can view other verified open to work details" ON public.open_to_work_details;

-- 2. Dedicated column-masked directory RPC for verified alumni & admins
CREATE OR REPLACE FUNCTION public.get_verified_alumni_directory()
RETURNS TABLE (
  id uuid,
  alumni_id text,
  status text,
  profile_photo text,
  first_name text,
  last_name text,
  pass_out_year text,
  highest_qualification text,
  specialization text,
  email text,
  mobile text,
  present_city text,
  present_state text,
  present_country text,
  employee_experiences jsonb,
  entrepreneur_experiences jsonb,
  is_open_to_work boolean,
  open_to_work_details jsonb,
  show_email boolean,
  show_phone boolean,
  show_company boolean,
  show_location boolean,
  profile_completeness integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_verified() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Verified alumni access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.alumni_id,
    p.status,
    p.profile_photo,
    COALESCE(pd.first_name, '') AS first_name,
    COALESCE(pd.last_name, '') AS last_name,
    COALESCE(pd.pass_out_year, '') AS pass_out_year,
    COALESCE(pd.highest_qualification, '') AS highest_qualification,
    COALESCE(pd.specialization, '') AS specialization,
    CASE
      WHEN COALESCE(ps.show_email, false) THEN pd.email
      ELSE NULL
    END AS email,
    CASE
      WHEN COALESCE(ps.show_phone, false) THEN cd.mobile
      ELSE NULL
    END AS mobile,
    CASE
      WHEN COALESCE(ps.show_location, false) THEN cd.present_city
      ELSE NULL
    END AS present_city,
    CASE
      WHEN COALESCE(ps.show_location, false) THEN cd.present_state
      ELSE NULL
    END AS present_state,
    CASE
      WHEN COALESCE(ps.show_location, false) THEN cd.present_country
      ELSE NULL
    END AS present_country,
    CASE
      WHEN COALESCE(ps.show_company, false) THEN COALESCE(emp.items, '[]'::jsonb)
      ELSE '[]'::jsonb
    END AS employee_experiences,
    CASE
      WHEN COALESCE(ps.show_company, false) THEN COALESCE(ent.items, '[]'::jsonb)
      ELSE '[]'::jsonb
    END AS entrepreneur_experiences,
    COALESCE(otw.is_open_to_work, false) AS is_open_to_work,
    CASE
      WHEN COALESCE(otw.is_open_to_work, false) THEN jsonb_build_object(
        'technicalSkills', COALESCE(otw.technical_skills, ''),
        'certifications', COALESCE(otw.certifications, ''),
        'softSkills', COALESCE(otw.soft_skills, ''),
        'other', COALESCE(otw.other, '')
      )
      ELSE NULL
    END AS open_to_work_details,
    COALESCE(ps.show_email, false) AS show_email,
    COALESCE(ps.show_phone, false) AS show_phone,
    COALESCE(ps.show_company, false) AS show_company,
    COALESCE(ps.show_location, false) AS show_location,
    ROUND((
      (
        (CASE WHEN NULLIF(btrim(COALESCE(pd.first_name, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.last_name, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.pass_out_year, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN pd.dob IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.blood_group, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.highest_qualification, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.email, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(p.profile_photo, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.specialization, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(pd.alt_email, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.mobile, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.present_city, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.present_state, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.present_country, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.present_pincode, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN NULLIF(btrim(COALESCE(cd.telephone, '')), '') IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN COALESCE(emp.has_any, false) OR COALESCE(ent.has_any, false) THEN 1 ELSE 0 END)
      )::numeric / 17.0
    ) * 100)::integer AS profile_completeness
  FROM public.profiles p
  LEFT JOIN public.personal_details pd ON pd.user_id = p.id
  LEFT JOIN public.contact_details cd ON cd.user_id = p.id
  LEFT JOIN public.privacy_settings ps ON ps.user_id = p.id
  LEFT JOIN public.open_to_work_details otw ON otw.user_id = p.id
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'companyName', COALESCE(e.company_name, ''),
          'designation', COALESCE(e.designation, ''),
          'startDate', COALESCE(e.start_date::text, ''),
          'endDate', COALESCE(e.end_date::text, ''),
          'isCurrentEmployer', COALESCE(e.is_current_employer, false),
          'city', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(e.city, '') ELSE '' END,
          'state', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(e.state, '') ELSE '' END,
          'country', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(e.country, '') ELSE '' END
        )
        ORDER BY e.is_current_employer DESC NULLS LAST, e.start_date DESC NULLS LAST, e.created_at ASC
      ) AS items,
      true AS has_any
    FROM public.employee_experiences e
    WHERE e.user_id = p.id
    HAVING count(*) > 0
  ) emp ON true
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(
        jsonb_build_object(
          'id', en.id,
          'companyName', COALESCE(en.company_name, ''),
          'natureOfBusiness', COALESCE(en.nature_of_business, ''),
          'city', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(en.city, '') ELSE '' END,
          'state', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(en.state, '') ELSE '' END,
          'country', CASE WHEN COALESCE(ps.show_location, false) THEN COALESCE(en.country, '') ELSE '' END
        )
        ORDER BY en.created_at ASC
      ) AS items,
      true AS has_any
    FROM public.entrepreneur_experiences en
    WHERE en.user_id = p.id
    HAVING count(*) > 0
  ) ent ON true
  WHERE p.status = 'verified'
  ORDER BY pd.first_name ASC NULLS LAST, pd.last_name ASC NULLS LAST, p.alumni_id ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_verified_alumni_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_verified_alumni_directory() TO authenticated, service_role;

-- 3. Scope all remaining Admin and Own-User policies from PUBLIC to authenticated

-- profiles
ALTER POLICY "Users can insert their own profile" ON public.profiles TO authenticated;
ALTER POLICY "Admins can view all profiles" ON public.profiles TO authenticated;
ALTER POLICY "Users can view their own profile" ON public.profiles TO authenticated;
ALTER POLICY "Admins can update all profiles" ON public.profiles TO authenticated;
ALTER POLICY "Users can update their own profile" ON public.profiles TO authenticated;

-- personal_details
ALTER POLICY "Users can insert their own personal details" ON public.personal_details TO authenticated;
ALTER POLICY "Admins can view all personal details" ON public.personal_details TO authenticated;
ALTER POLICY "Users can view their own personal details" ON public.personal_details TO authenticated;
ALTER POLICY "Users can update their own personal details" ON public.personal_details TO authenticated;

-- contact_details
ALTER POLICY "Users can insert their own contact details" ON public.contact_details TO authenticated;
ALTER POLICY "Admins can view all contact details" ON public.contact_details TO authenticated;
ALTER POLICY "Users can view their own contact details" ON public.contact_details TO authenticated;
ALTER POLICY "Users can update their own contact details" ON public.contact_details TO authenticated;

-- employee_experiences
ALTER POLICY "Users can delete their own employee experiences" ON public.employee_experiences TO authenticated;
ALTER POLICY "Users can insert their own employee experiences" ON public.employee_experiences TO authenticated;
ALTER POLICY "Admins can view all employee experiences" ON public.employee_experiences TO authenticated;
ALTER POLICY "Users can view their own employee experiences" ON public.employee_experiences TO authenticated;
ALTER POLICY "Users can update their own employee experiences" ON public.employee_experiences TO authenticated;

-- entrepreneur_experiences
ALTER POLICY "Users can delete their own entrepreneur experiences" ON public.entrepreneur_experiences TO authenticated;
ALTER POLICY "Users can insert their own entrepreneur experiences" ON public.entrepreneur_experiences TO authenticated;
ALTER POLICY "Admins can view all entrepreneur experiences" ON public.entrepreneur_experiences TO authenticated;
ALTER POLICY "Users can view their own entrepreneur experiences" ON public.entrepreneur_experiences TO authenticated;
ALTER POLICY "Users can update their own entrepreneur experiences" ON public.entrepreneur_experiences TO authenticated;

-- open_to_work_details
ALTER POLICY "Users can insert their own open to work details" ON public.open_to_work_details TO authenticated;
ALTER POLICY "Admins can view all open to work details" ON public.open_to_work_details TO authenticated;
ALTER POLICY "Users can view their own open to work details" ON public.open_to_work_details TO authenticated;
ALTER POLICY "Users can update their own open to work details" ON public.open_to_work_details TO authenticated;

-- privacy_settings
ALTER POLICY "Users can insert their own privacy settings" ON public.privacy_settings TO authenticated;
ALTER POLICY "Admins can view all privacy settings" ON public.privacy_settings TO authenticated;
ALTER POLICY "Users can view their own privacy settings" ON public.privacy_settings TO authenticated;
ALTER POLICY "Users can update their own privacy settings" ON public.privacy_settings TO authenticated;

-- e_vouchers
ALTER POLICY "Admins can insert vouchers" ON public.e_vouchers TO authenticated;
ALTER POLICY "Admins can view all vouchers" ON public.e_vouchers TO authenticated;
ALTER POLICY "Users can view their own vouchers" ON public.e_vouchers TO authenticated;

-- event_registrations
ALTER POLICY "Users can insert their own registrations" ON public.event_registrations TO authenticated;
ALTER POLICY "Admins can view all registrations" ON public.event_registrations TO authenticated;
ALTER POLICY "Users can view their own registrations" ON public.event_registrations TO authenticated;
ALTER POLICY "Admins can update all registrations" ON public.event_registrations TO authenticated;
ALTER POLICY "Users can update their own registrations" ON public.event_registrations TO authenticated;

-- event_sponsorships
ALTER POLICY "Admins can view all sponsorships" ON public.event_sponsorships TO authenticated;
ALTER POLICY "Users can view their own sponsorships" ON public.event_sponsorships TO authenticated;
ALTER POLICY "Admins can update all sponsorships" ON public.event_sponsorships TO authenticated;

-- guest_sponsorships
ALTER POLICY "Admins can view guest sponsorships" ON public.guest_sponsorships TO authenticated;
ALTER POLICY "Admins can update guest sponsorships" ON public.guest_sponsorships TO authenticated;

-- events: Admin policy -> authenticated; "Public can view active events" stays TO anon, authenticated
ALTER POLICY "Admins can manage events" ON public.events TO authenticated;

-- executive_committee: Admin policy -> authenticated; public SELECT -> anon, authenticated
ALTER POLICY "Admins can manage executive committee" ON public.executive_committee TO authenticated;
ALTER POLICY "Anyone can view active executive committee" ON public.executive_committee TO anon, authenticated;

-- 4. Revoke PUBLIC and anon EXECUTE on public.is_admin() and public.is_verified()
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_verified() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified() TO authenticated, service_role;

COMMIT;
