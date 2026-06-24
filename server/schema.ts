/**
 * MOMENTUM AI - Database Schema Definition & TypeScript interfaces
 * Supports multi-user OAuth authentication, projects, milestones, sync markers, and extension logs.
 * This file models the relational / database entities, ready for SQL or Firestore.
 */

export interface User {
  id: string; // Unique primary key, matches OAuth provider's subject ID
  email: string;
  name: string;
  avatarUrl?: string;
  oauthProvider: "google" | "github" | "local";
  oauthId: string; // The specific OAuth ID returned by the identity provider
  accessToken?: string; // Stored encryptedly for API sync like Google Calendar/Gmail
  refreshToken?: string; // Stored encryptedly for background credential renewal
  tokenExpiresAt?: number; // Unix timestamp for token expiration
  createdAt: Date;
}

export interface Project {
  id: string; // UUID or unique key
  userId: string; // Foreign key: User.id
  title: string; // Project or course title
  description?: string;
  finalDeadline: string; // Date string: YYYY-MM-DD
  rawSourceText?: string; // Uploaded syllabus or brief source
  createdAt: Date;
}

export interface Milestone {
  id: string;
  projectId: string; // Foreign key: Project.id
  userId: string; // Foreign key: User.id
  title: string;
  deadline: string; // Date string: YYYY-MM-DD
  estimatedHours: number; // For risk calculation
  status: "pending" | "in_progress" | "completed";
  notes?: string;
  createdAt: Date;
}

export interface CalendarSync {
  id: string;
  userId: string; // Foreign key: User.id
  milestoneId: string; // Foreign key: Milestone.id
  googleEventId: string; // Google Calendar Event Identifier
  syncedAt: Date;
}

export interface ExtensionEmailDraft {
  id: string;
  userId: string;
  milestoneId: string;
  subject: string;
  body: string;
  recipientEmail?: string;
  createdAt: Date;
}

/**
 * SQL DDL Schema Blueprint for relational databases (e.g. Cloud SQL, PostgreSQL, SQLite)
 */
export const SQL_SCHEMA_BLUEPRINT = `
-- Users Table with OAuth fields
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(255) PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  avatar_url TEXT,
  oauth_provider VARCHAR(50) NOT NULL,
  oauth_id VARCHAR(255) UNIQUE NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  token_expires_at BIGINT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Projects Table (syllabus / brief sources)
CREATE TABLE IF NOT EXISTS projects (
  id VARCHAR(255) PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  final_deadline DATE NOT NULL,
  raw_source_text TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Milestones / Tasks Table
CREATE TABLE IF NOT EXISTS milestones (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  deadline DATE NOT NULL,
  estimated_hours DECIMAL(5, 2) NOT NULL DEFAULT 0.0,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Google Calendar synchronization tracking table
CREATE TABLE IF NOT EXISTS calendar_syncs (
  id VARCHAR(255) PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milestone_id VARCHAR(255) NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
  google_event_id VARCHAR(255) NOT NULL,
  synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Extension Email Draft stubs
CREATE TABLE IF NOT EXISTS extension_email_drafts (
  id VARCHAR(255) PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milestone_id VARCHAR(255) NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  recipient_email VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indices for performance & multi-tenant isolation
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_milestones_project ON milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_milestones_user ON milestones(user_id);
`;
