// Admin Profile Functions
import { getAdminProfile, setAdminProfile, updateAdminProfile } from "../data/AdminProfile";
import type { AdminProfile } from "../interfaces/AdminProfile";
import { adminSupabase } from "../services/Supabase";

const toAdminProfile = (uid: string, raw: any): AdminProfile | null => {
  if (!raw || typeof raw !== "object") return null;
  const value = raw.value && typeof raw.value === "object" ? raw.value : raw.payload && typeof raw.payload === "object" ? raw.payload : raw;
  const firstName = String(value.firstName || "").trim();
  const lastName = String(value.lastName || "").trim();
  const displayName = String(value.displayName || value.name || `${firstName} ${lastName}`.trim()).trim();
  const email = String(value.email || "").trim();

  if (!displayName && !email && !value.phone && !value.photoURL) return null;

  return {
    uid,
    name: displayName || email || "Admin",
    email,
    position: value.position || value.title || "",
    photoURL: value.photoURL || value.photo || "",
    phone: value.phone || "",
    company: value.company || value.companyName || "",
    instagram: value.instagram || value.companyInstagram || "",
    linkedin: value.linkedin || value.companyLinkedin || "",
    twitter: value.twitter || value.companyTwitter || "",
    facebook: value.facebook || value.companyFacebook || "",
    website: value.website || value.companyWebsite || "",
    companyWebsite: value.companyWebsite || value.website || "",
    companyLinkedin: value.companyLinkedin || "",
    companyInstagram: value.companyInstagram || "",
    companyFacebook: value.companyFacebook || "",
    companyTwitter: value.companyTwitter || "",
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

const fetchPublicProfileFallback = async (uid: string): Promise<AdminProfile | null> => {
  const sb = adminSupabase();

  const { data: profileRow } = await sb.from("admin_profiles").select("payload").eq("id", uid).maybeSingle();
  const profile = toAdminProfile(uid, profileRow);
  if (profile) return profile;

  const { data: staffCardRow } = await sb
    .from("admin_kv")
    .select("value")
    .eq("path", `admin/staffCards/items/${uid}`)
    .maybeSingle();
  const staffCard = toAdminProfile(uid, staffCardRow);
  if (staffCard) return staffCard;

  const { data: legacyStaffCardRow } = await sb
    .from("admin_kv")
    .select("value")
    .eq("path", `admin/staffCards/${uid}`)
    .maybeSingle();
  return toAdminProfile(uid, legacyStaffCardRow);
};

/**
 * Get admin profile (wrapper function)
 */
export const fetchAdminProfile = async (uid: string): Promise<AdminProfile | null> => {
  try {
    const profile = await getAdminProfile(uid);
    if (profile) return toAdminProfile(uid, profile);
  } catch {
    // Public QR pages do not have Firebase auth; fall back to public Supabase rows.
  }
  return await fetchPublicProfileFallback(uid);
};

/**
 * Create or update admin profile (wrapper function)
 */
export const saveAdminProfile = async (profile: AdminProfile): Promise<boolean> => {
  return await setAdminProfile(profile);
};

/**
 * Update admin profile fields (wrapper function)
 */
export const updateAdminProfileFields = async (uid: string, updates: Partial<AdminProfile>): Promise<boolean> => {
  return await updateAdminProfile(uid, updates);
};
