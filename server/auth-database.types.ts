import type { UserRole } from '../src/types/venuza.js';

export interface AuthProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  roles: UserRole[];
  created_at: string;
  updated_at: string;
}

export interface AuthDatabase {
  public: {
    Tables: {
      profiles: {
        Row: AuthProfileRow & Record<string, unknown>;
        Insert: Partial<AuthProfileRow> & Pick<AuthProfileRow, 'id' | 'email'> & Record<string, unknown>;
        Update: Partial<AuthProfileRow> & Record<string, unknown>;
        Relationships: [];
      };
    };
    Views: {};
    Functions: {};
  };
}
