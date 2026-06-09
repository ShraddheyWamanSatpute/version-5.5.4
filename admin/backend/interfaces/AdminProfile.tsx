// Admin Profile Interface for Admin Backend
export interface AdminProfile {
  uid: string;
  name: string;
  email: string;
  position?: string;
  photoURL?: string;
  phone?: string;
  company?: string;
  instagram?: string;
  linkedin?: string;
  twitter?: string;
  website?: string;
  facebook?: string;
  companyWebsite?: string;
  companyLinkedin?: string;
  companyInstagram?: string;
  companyFacebook?: string;
  companyTwitter?: string;
  createdAt?: number;
  updatedAt?: number;
}
