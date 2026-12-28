// The site's email settings (Site → Email in the admin panel)

// As saved in site_settings (key 'email'). pass = the SMTP password, encrypted.
export interface StoredEmailSettings {
  host: string; // "smtp.hostinger.com"
  port: number; // 465 or 587
  user: string; // "no-reply@example.com"
  pass: string | null; // encrypted: "iv.tag.data" (base64url); null = no password
  from_name: string; // "W3Map"
  from_email: string; // "no-reply@example.com"
  site_url: string; // "https://w3map.net": the links in the emails start with it
}

// What the panel gets: never the password, only whether one is saved
export interface EmailSettingsView {
  source: 'panel' | 'server' | 'none'; // where the settings in use come from
  host: string;
  port: number;
  user: string;
  has_password: boolean;
  password_unreadable: boolean; // saved with another JWT_SECRET: type it again
  from_name: string;
  from_email: string;
  site_url: string;
  updated_at: string | null;
  updated_by: string | null; // username
}

// What the panel sends. pass: undefined / "" = keep the saved one, null = remove it
export interface EmailSettingsInput {
  host: string;
  port: number;
  user: string;
  pass?: string | null;
  from_name: string;
  from_email: string;
  site_url: string;
}
