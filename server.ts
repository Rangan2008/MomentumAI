/**
 * MOMENTUM AI - Express Full-Stack Server
 * Combines project management, syllabus extraction, dynamic risk scores, stubs, and static file serving.
 */

import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { getApps, initializeApp as initAdminApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createServer as createViteServer } from "vite";
import { Milestone, Project } from "./server/schema";
import { calculateMilestoneRisk, RiskResult } from "./server/riskScoring";
import { extractProjectMilestones } from "./server/geminiService";

dotenv.config();

// Standard evaluation date pinned to current local time metadata in AI Studio
const REFERENCE_DATE = "2026-06-22";

interface TaskWithRisk extends Milestone {
  risk: RiskResult;
}

interface ProjectWithDetails extends Project {
  milestones: TaskWithRisk[];
  aggregateRisk: number; // Avg risk of active tasks
}

// Initialize Firebase Admin SDK
let db: any;
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  let databaseId: string | undefined = undefined;
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    databaseId = config.firestoreDatabaseId;
    if (!getApps().length) {
      initAdminApp({
        projectId: config.projectId,
      });
      console.log("[MOMENTUM AI] Firebase Admin SDK initialized successfully with projectId:", config.projectId);
    }
  } else {
    if (!getApps().length) {
      initAdminApp();
      console.log("[MOMENTUM AI] Firebase Admin SDK initialized with Application Default Credentials.");
    }
  }
  db = databaseId ? getFirestore(databaseId) : getFirestore();
} catch (error) {
  console.error("[MOMENTUM AI] Firebase Admin SDK initialization error:", error);
  db = getFirestore();
}

// Helper to sanitize date objects retrieved from Firestore
function mapDocData(data: any): any {
  if (!data) return data;
  const clone = { ...data };
  if (clone.createdAt && typeof clone.createdAt.toDate === "function") {
    clone.createdAt = clone.createdAt.toDate().toISOString();
  } else if (clone.createdAt && clone.createdAt._seconds) {
    clone.createdAt = new Date(clone.createdAt._seconds * 1000).toISOString();
  }
  if (Array.isArray(clone.milestones)) {
    clone.milestones = clone.milestones.map((m: any) => {
      const mc = { ...m };
      if (mc.createdAt && typeof mc.createdAt.toDate === "function") {
        mc.createdAt = mc.createdAt.toDate().toISOString();
      } else if (mc.createdAt && mc.createdAt._seconds) {
        mc.createdAt = new Date(mc.createdAt._seconds * 1000).toISOString();
      }
      return mc;
    });
  }
  return clone;
}

// Helper to retrieve seed projects dynamically
function getSeedProjectsForUser(uId: string): ProjectWithDetails[] {
  const proj1Id = `proj-cs450-${uId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const proj2Id = `proj-capstone-${uId.replace(/[^a-zA-Z0-9]/g, "")}`;

  const seed1: Milestone[] = [
    {
      id: `ms-1-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj1Id,
      userId: uId,
      title: "SRS Documentation & System Figma Wireframes",
      deadline: "2026-06-25",
      estimatedHours: 8,
      status: "completed",
      notes: "Establish software flow charts, define database API routers, and present initial high-fidelity Figma designs to professor.",
      createdAt: new Date().toISOString() as any
    },
    {
      id: `ms-2-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj1Id,
      userId: uId,
      title: "Express Backend Boilerplate & Auth Middleware Design",
      deadline: "2026-06-28",
      estimatedHours: 10,
      status: "in_progress",
      notes: "Setup JSON Web Token authorization routing, deploy database schemas, and establish verified API endpoints on test environment.",
      createdAt: new Date().toISOString() as any
    },
    {
      id: `ms-3-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj1Id,
      userId: uId,
      title: "Component Engine & Dynamic Dashboard Views",
      deadline: "2026-07-03",
      estimatedHours: 18,
      status: "pending",
      notes: "Write modular frontend panels, hook up state managers, and verify data flows correctly into risk-calculation widgets.",
      createdAt: new Date().toISOString() as any
    },
    {
      id: `ms-4-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj1Id,
      userId: uId,
      title: "Full Integration Testing & Final Production Deploy",
      deadline: "2026-07-15",
      estimatedHours: 12,
      status: "pending",
      notes: "Complete comprehensive unit tests, benchmark performance targets, and execute Cloud Run docker deployment.",
      createdAt: new Date().toISOString() as any
    }
  ];

  const seed2: Milestone[] = [
    {
      id: `msc-1-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj2Id,
      userId: uId,
      title: "Core Thesis Statement & Outline Draft",
      deadline: "2026-06-21",
      estimatedHours: 6,
      status: "pending",
      notes: "Confirm Thesis director, structure 6 modular chapters, and submit proposal outline for review.",
      createdAt: new Date().toISOString() as any
    },
    {
      id: `msc-2-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj2Id,
      userId: uId,
      title: "Primary Academic Literature Bibliography",
      deadline: "2026-06-29",
      estimatedHours: 15,
      status: "in_progress",
      notes: "Assemble 15 peer-reviewed journals on machine learning optimization techniques and review relevant source methodology.",
      createdAt: new Date().toISOString() as any
    },
    {
      id: `msc-3-${uId.replace(/[^a-zA-Z0-9]/g, "")}`,
      projectId: proj2Id,
      userId: uId,
      title: "Chapter 1 & 2 Completed Review",
      deadline: "2026-07-08",
      estimatedHours: 20,
      status: "pending",
      notes: "Draft introduction and literature review sections containing extensive theoretical foundations.",
      createdAt: new Date().toISOString() as any
    }
  ];

  const milestonesWithRisk1 = seed1.map(ms => {
    const risk = calculateMilestoneRisk(ms, seed1, REFERENCE_DATE);
    return { ...ms, risk } as TaskWithRisk;
  });

  const active1 = milestonesWithRisk1.filter(m => m.status !== "completed");
  const avgRisk1 = active1.length > 0 ? Math.round(active1.reduce((acc, m) => acc + m.risk.score, 0) / active1.length) : 0;

  const milestonesWithRisk2 = seed2.map(ms => {
    const risk = calculateMilestoneRisk(ms, seed2, REFERENCE_DATE);
    return { ...ms, risk } as TaskWithRisk;
  });

  const active2 = milestonesWithRisk2.filter(m => m.status !== "completed");
  const avgRisk2 = active2.length > 0 ? Math.round(active2.reduce((acc, m) => acc + m.risk.score, 0) / active2.length) : 0;

  return [
    {
      id: proj1Id,
      userId: uId,
      title: "CS450 Software Synthesis Project",
      description: "Multi-tenant enterprise cloud scheduling system built in React, Node, and PostgreSQL.",
      finalDeadline: "2026-07-15",
      rawSourceText: "Syllabus CS450... Project deliverables: Figma wireframes due 25 June. Backend server due 28 June. Complete layout engine due 3 July. Final production launch due 15 July.",
      createdAt: new Date().toISOString() as any,
      milestones: milestonesWithRisk1,
      aggregateRisk: avgRisk1
    },
    {
      id: proj2Id,
      userId: uId,
      title: "ENG499 Senior Literature Capstone",
      description: "Scholarly research analysis assessing deep neural learning models vs cognitive structures.",
      finalDeadline: "2026-07-29",
      rawSourceText: "ENG499 Senior Thesis instructions. Outline due 21 June. Lit review due 29 June. Chapter 1-2 draft due 8 July. Final document presentation 29 July.",
      createdAt: new Date().toISOString() as any,
      milestones: milestonesWithRisk2,
      aggregateRisk: avgRisk2
    }
  ];
}

// Extracts host and resolves a clean secure APP URL
const getAppUrl = (req: Request) => {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/$/, "");
  }
  return (req.protocol + "://" + req.get("host")).replace(/\/$/, "");
};

// Extracts request scoping user ID securely
const getUserId = (req: Request) => {
  return (req.headers["x-user-id"] as string) || "user-demo-student";
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // ----------------------------------------------------
  // API ROUTES
  // ----------------------------------------------------

  // 1. Auth Endpoint: Construct authorization url
  app.get("/api/auth/url", (req: Request, res: Response) => {
    const isMock = !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET;
    const base = getAppUrl(req);
    
    if (isMock) {
      return res.json({ 
        url: `${base}/auth/mock-sso`,
        isMock: true
      });
    }

    const redirectUri = `${base}/auth/callback`;
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      prompt: "select_account"
    });

    res.json({ 
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      isMock: false
    });
  });

  // Mock SSO flow page UI for preview
  app.get("/auth/mock-sso", (req: Request, res: Response) => {
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Momentum AI - Demo Authenticator</title>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          body { font-family: 'Inter', sans-serif; }
        </style>
      </head>
      <body class="bg-[#0b0f19] text-[#f8fafc] flex flex-col items-center justify-center min-h-screen p-4">
        <div class="w-full max-w-md bg-[#111827]/80 border border-slate-850 border-slate-800 p-8 rounded-2xl shadow-2xl text-center backdrop-blur-md">
          <div class="flex justify-center mb-6">
            <div class="h-12 w-12 rounded-xl bg-gradient-to-tr from-indigo-500 to-emerald-400 flex items-center justify-center font-bold text-slate-950 text-2xl tracking-tight shadow-md">M</div>
          </div>
          <h2 class="text-2xl font-bold mb-2 bg-gradient-to-r from-indigo-400 to-emerald-300 bg-clip-text text-transparent w-full">Demo SSO Sandbox Gateway</h2>
          <p class="text-sm text-slate-400 mb-6 font-light">Google Client keys aren't configured in .env. Experience complete OAuth login simulation inside AI Studio below.</p>
          
          <div class="space-y-4">
            <button onclick="loginAs('Sarah Jenkins', 'sarah.j@university.edu', 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150')" class="w-full flex items-center justify-between p-4 bg-slate-900 border border-slate-800 hover:border-slate-750 hover:bg-slate-850/80 rounded-xl transition-all cursor-pointer group">
              <div class="flex items-center space-x-3 text-left">
                <img src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150" class="h-10 w-10 rounded-full border border-slate-800" />
                <div>
                  <div class="font-semibold text-sm group-hover:text-emerald-400">Sarah Jenkins</div>
                  <div class="text-xs text-slate-400">sarah.j@university.edu</div>
                </div>
              </div>
              <span class="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded font-medium">Connect</span>
            </button>

            <button onclick="loginAs('Alex Mercer', 'alex.mercer@cs.edu', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150')" class="w-full flex items-center justify-between p-4 bg-slate-900 border border-slate-800 hover:border-slate-750 hover:bg-slate-850/80 rounded-xl transition-all cursor-pointer group">
              <div class="flex items-center space-x-3 text-left">
                <img src="https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150" class="h-10 w-10 rounded-full border border-slate-800" />
                <div>
                  <div class="font-semibold text-sm group-hover:text-emerald-400">Alex Mercer</div>
                  <div class="text-xs text-slate-400">alex.mercer@cs.edu</div>
                </div>
              </div>
              <span class="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded font-medium">Connect</span>
            </button>
            
            <div class="relative py-2">
              <div class="absolute inset-0 flex items-center"><div class="w-full border-t border-slate-800/80"></div></div>
              <div class="relative flex justify-center text-xs uppercase"><span class="bg-[#0b0f19] px-2 text-slate-500">Or use custom profile</span></div>
            </div>

            <div class="flex gap-2">
              <input type="text" id="customName" placeholder="Full Name" class="bg-slate-950 text-sm p-3 rounded-lg border border-slate-800 w-1/2 focus:outline-none focus:border-indigo-500 text-slate-200" value="Guest Student" />
              <input type="email" id="customEmail" placeholder="email@edu.com" class="bg-slate-950 text-sm p-3 rounded-lg border border-slate-800 w-1/2 focus:outline-none focus:border-indigo-500 text-slate-200" value="guest@edu.com" />
            </div>
            <button onclick="loginCustom()" class="w-full py-3 bg-gradient-to-r from-indigo-500 to-emerald-400 hover:from-indigo-400 hover:to-emerald-300 text-slate-950 font-bold rounded-lg transition-all shadow-md cursor-pointer text-sm">Sign In Sandbox Profile</button>
          </div>
        </div>

        <script>
          function sendUser(payload) {
            try {
              if (window.opener && typeof window.opener.postMessage === 'function') {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', user: payload }, '*');
                window.close();
                return;
              }
            } catch (err) {
              console.error("Accessing opener failed, falling back to href:", err);
            }
            localStorage.setItem('momentum_user', JSON.stringify(payload));
            window.location.href = '/';
          }

          function loginAs(name, email, pic) {
            sendUser({
              id: 'user-' + email.split('@')[0],
              name: name,
              email: email,
              picture: pic,
              isMock: true
            });
          }

          function loginCustom() {
            const name = document.getElementById('customName').value || 'Guest Student';
            const email = document.getElementById('customEmail').value || 'guest@edu.com';
            const id = 'user-' + email.replace(/[^a-zA-Z0-9]/g, '');
            sendUser({
              id,
              name,
              email,
              picture: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150',
              isMock: true
            });
          }
        </script>
      </body>
      </html>
    `);
  });

  // Real Google Callback handler
  app.get(["/auth/callback", "/auth/callback/"], async (req: Request, res: Response) => {
    const { code } = req.query;
    const base = getAppUrl(req);
    
    if (!code) {
      return res.status(400).send("Authorization code is missing");
    }

    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code: code as string,
          client_id: process.env.GOOGLE_CLIENT_ID!,
          client_secret: process.env.GOOGLE_CLIENT_SECRET!,
          redirect_uri: `${base}/auth/callback`,
          grant_type: "authorization_code"
        })
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        throw new Error(`Failed to exchange authorization code: ${errorText}`);
      }

      const tokens = await tokenResponse.json();
      
      const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}` }
      });
      
      const profile = await userRes.json();
      const userPayload = {
        id: `google-${profile.id}`,
        name: profile.name,
        email: profile.email,
        picture: profile.picture,
        isMock: false
      };

      res.send(`
        <html>
          <body style="background-color: #0b0f19; color: #f8fafc; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0;">
            <div style="text-align: center; max-width: 400px; padding: 2rem; border-radius: 1rem; border: 1px solid #1e293b; background-color: #0f172a;">
              <h2 style="color: #10b981; margin-bottom: 0.5rem; font-weight: 600;">Google Sign-In Successful!</h2>
              <p style="color: #94a3b8; font-size: 0.875rem; margin-bottom: 1.5rem;">Configuring session and syncing calendars...</p>
              <script>
                try {
                  if (window.opener && typeof window.opener.postMessage === 'function') {
                    window.opener.postMessage({ 
                      type: 'OAUTH_AUTH_SUCCESS', 
                      user: ${JSON.stringify(userPayload)} 
                    }, '*');
                    window.close();
                  } else {
                    localStorage.setItem('momentum_user', JSON.stringify(${JSON.stringify(userPayload)}));
                    window.location.href = '/';
                  }
                } catch (err) {
                  console.error("Popup communication error:", err);
                  localStorage.setItem('momentum_user', JSON.stringify(${JSON.stringify(userPayload)}));
                  window.location.href = '/';
                }
              </script>
            </div>
          </body>
        </html>
      `);
    } catch (err: any) {
      console.error("Google AuthCallback exchange failed:", err);
      res.status(500).send(`
        <html>
          <body style="background-color: #0b0f19; color: #ef4444; font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh;">
            <div style="text-align: center; max-width: 500px; padding: 2rem; border-radius: 1rem; border: 1px solid #7f1d1d; background-color: #450a0a;">
              <h3>Authentication Handshake Failed</h3>
              <p style="color: #fca5a5; font-size: 0.875rem;">${err.message}</p>
              <button onclick="window.close()" style="background-color: #ef4444; color: white; border: none; padding: 0.5rem 1rem; border-radius: 0.375rem; font-weight: bold; cursor: pointer;">Close Window</button>
            </div>
          </body>
        </html>
      `);
    }
  });

  // 1. Get List of Projects for Logged In User
  app.get("/api/projects", async (req: Request, res: Response) => {
    try {
      const uId = getUserId(req);
      
      const projectsSnap = await db.collection("projects").where("userId", "==", uId).get();
      let userProjects: any[] = [];
      projectsSnap.forEach(doc => {
        userProjects.push(mapDocData(doc.data()));
      });

      if (userProjects.length === 0) {
        // Seed database for this user
        console.log(`[MOMENTUM AI] Seeding initial course projects for user: ${uId}`);
        const seedProjects = getSeedProjectsForUser(uId);
        for (const proj of seedProjects) {
          await db.collection("projects").doc(proj.id).set(proj);
          userProjects.push(proj);
        }
      }

      // Recalculate risks dynamically based on newest status changes prior to serving
      const projects = userProjects.map((proj) => {
        const plainMilestones = proj.milestones.map(({ risk, ...m }: any) => m as Milestone);
        const milestonesWithUpdatedRisk = plainMilestones.map((m: any) => {
          const risk = calculateMilestoneRisk(m, plainMilestones, REFERENCE_DATE);
          return { ...m, risk } as TaskWithRisk;
        });

        const active = milestonesWithUpdatedRisk.filter(m => m.status !== "completed");
        const aggregateRisk = active.length > 0
          ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
          : 0;

        return {
          ...proj,
          milestones: milestonesWithUpdatedRisk,
          aggregateRisk
        };
      });

      res.json(projects);
    } catch (err: any) {
      console.error("Error loading projects from Firestore:", err);
      res.status(500).json({ error: "Failed to load projects", details: err.message });
    }
  });

  // 2. Extract Milestones & Create Project from Syllabus associated with logged-in user
  app.post("/api/projects/extract", async (req: Request, res: Response) => {
    const { title, sourceText } = req.body;
    const activeUserId = getUserId(req);

    if (!sourceText || sourceText.trim() === "") {
      return res.status(400).json({ error: "Source textbook, syllabus, or project brief text is required." });
    }

    try {
      console.log("[MOMENTUM AI] Extracting milestones using Gemini API for user:", activeUserId);
      const extraction = await extractProjectMilestones(sourceText, REFERENCE_DATE);

      const projectId = `proj-${Date.now()}`;

      // Assemble raw syllabus milestones into app format
      const finalTitle = title || extraction.projectTitle || "Syllabus Project Planner";
      
      const newMilestones: Milestone[] = extraction.milestones.map((m, index) => ({
        id: `ms-${projectId}-${index}`,
        projectId,
        userId: activeUserId,
        title: m.title,
        deadline: m.deadline,
        estimatedHours: m.estimatedHours,
        status: "pending",
        notes: m.notes,
        createdAt: new Date().toISOString() as any
      }));

      // Calculate initial risks
      const milestonesWithRisk = newMilestones.map((ms) => {
        const risk = calculateMilestoneRisk(ms, newMilestones, REFERENCE_DATE);
        return { ...ms, risk } as TaskWithRisk;
      });

      const active = milestonesWithRisk.filter(m => m.status !== "completed");
      const aggregateRisk = active.length > 0
        ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
        : 0;

      const newProject: ProjectWithDetails = {
        id: projectId,
        userId: activeUserId,
        title: finalTitle,
        description: extraction.notes || "Auto-generated milestone schedule.",
        finalDeadline: extraction.finalDeadline || "2026-07-30",
        rawSourceText: sourceText,
        createdAt: new Date().toISOString() as any,
        milestones: milestonesWithRisk,
        aggregateRisk
      };

      // Return the new project directly; saving is completed client-side to ensure permissions success.
      res.status(201).json(newProject);
    } catch (err: any) {
      console.error("[MOMENTUM AI] Extraction error:", err);
      res.status(500).json({ error: "Throttled or failed to process. Falling back onto pre-configured local schema analysis.", details: err.message });
    }
  });

  // 3. Update Milestone Status / Hours / Due Date
  app.put("/api/projects/:projectId/milestones/:milestoneId", async (req: Request, res: Response) => {
    try {
      const { projectId, milestoneId } = req.params;
      const { title, deadline, estimatedHours, status, notes } = req.body;
      const activeUserId = getUserId(req);

      const projectDoc = await db.collection("projects").doc(projectId).get();
      if (!projectDoc.exists) {
        return res.status(404).json({ error: "Course Project not found" });
      }
      const project = mapDocData(projectDoc.data()) as ProjectWithDetails;
      if (project.userId !== activeUserId) {
        return res.status(403).json({ error: "Unauthorized access" });
      }

      const milestoneIndex = project.milestones.findIndex(m => m.id === milestoneId);
      if (milestoneIndex === -1) {
        return res.status(404).json({ error: "Milestone milestone could not be found" });
      }

      // Capture previous state and merge values
      const original = project.milestones[milestoneIndex];
      const updatedMilestone: Milestone = {
        ...original,
        title: title !== undefined ? title : original.title,
        deadline: deadline !== undefined ? deadline : original.deadline,
        estimatedHours: estimatedHours !== undefined ? Number(estimatedHours) : original.estimatedHours,
        status: status !== undefined ? status : original.status,
        notes: notes !== undefined ? notes : original.notes
      };

      // Swap in update
      project.milestones[milestoneIndex] = {
        ...updatedMilestone,
        risk: original.risk // Temp, calculated globally next
      };

      // Recalculate risks for all tasks in this project
      const plainMilestones = project.milestones.map(({ risk, ...m }) => m as Milestone);
      project.milestones = plainMilestones.map((m) => {
        const risk = calculateMilestoneRisk(m, plainMilestones, REFERENCE_DATE);
        return { ...m, risk } as TaskWithRisk;
      });

      const active = project.milestones.filter(m => m.status !== "completed");
      project.aggregateRisk = active.length > 0
        ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
        : 0;

      await db.collection("projects").doc(projectId).set(project);

      res.json({ project, updatedMilestone: project.milestones[milestoneIndex] });
    } catch (err: any) {
      console.error("Error updating milestone:", err);
      res.status(500).json({ error: "Failed to update milestone", details: err.message });
    }
  });

  // 4. Add custom milestone manually
  app.post("/api/projects/:projectId/milestones", async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const { title, deadline, estimatedHours, notes } = req.body;
      const activeUserId = getUserId(req);

      const projectDoc = await db.collection("projects").doc(projectId).get();
      if (!projectDoc.exists) {
        return res.status(404).json({ error: "Project not found" });
      }
      const project = mapDocData(projectDoc.data()) as ProjectWithDetails;
      if (project.userId !== activeUserId) {
        return res.status(403).json({ error: "Unauthorized access" });
      }

      const newMilestone: Milestone = {
        id: `ms-manual-${Date.now()}`,
        projectId,
        userId: activeUserId,
        title: title || "New Milestone",
        deadline: deadline || "2026-07-01",
        estimatedHours: isNaN(estimatedHours) ? 5 : Number(estimatedHours),
        status: "pending",
        notes: notes || "",
        createdAt: new Date().toISOString() as any
      };

      project.milestones.push({
        ...newMilestone,
        risk: { score: 20, reasons: ["Initializing..."], summaryText: "Pending recalculation." }
      });

      // Recalculate
      const plainMilestones = project.milestones.map(({ risk, ...m }) => m as Milestone);
      project.milestones = plainMilestones.map((m) => {
        const risk = calculateMilestoneRisk(m, plainMilestones, REFERENCE_DATE);
        return { ...m, risk } as TaskWithRisk;
      });

      const active = project.milestones.filter(m => m.status !== "completed");
      project.aggregateRisk = active.length > 0
        ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
        : 0;

      await db.collection("projects").doc(projectId).set(project);

      res.status(201).json(project);
    } catch (err: any) {
      console.error("Error adding milestone:", err);
      res.status(500).json({ error: "Failed to add milestone", details: err.message });
    }
  });

  // 5. Delete project completely
  app.delete("/api/projects/:projectId", async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const activeUserId = getUserId(req);
      
      const projectDoc = await db.collection("projects").doc(projectId).get();
      if (!projectDoc.exists) {
        return res.status(404).json({ error: "Project not found" });
      }
      const project = mapDocData(projectDoc.data());
      if (project.userId !== activeUserId) {
        return res.status(403).json({ error: "Unauthorized access" });
      }
      
      await db.collection("projects").doc(projectId).delete();
      res.json({ success: true, message: "Project deleted successfully" });
    } catch (err: any) {
      console.error("Error deleting project:", err);
      res.status(500).json({ error: "Failed to delete project", details: err.message });
    }
  });

  // 6. SYNC CALENDAR STUB
  app.post("/api/sync-calendar", (req: Request, res: Response) => {
    const { milestoneId, title, deadline } = req.body;
    console.log(`[MOMENTUM AI - GOOGLE CALENDAR ENGINE SYNC STUB]`);
    console.log(`- Action: Creating calendar event for milestone '${title}'`);
    console.log(`- Scheduled Date: ${deadline}`);
    console.log(`- Status: Logged console event stub successfully.`);

    res.json({
      success: true,
      googleEventId: `gcal_g_event_${Math.random().toString(36).substr(2, 9)}`,
      syncedAt: new Date().toISOString(),
      message: `Successfully generated Google Calendar invite event for: "${title}" due on ${deadline}.`
    });
  });

  // 7. DRAFT EMAIL STUB
  app.post("/api/draft-email", (req: Request, res: Response) => {
    const { milestoneId, projectTitle, milestoneTitle, currentDeadline, riskScore } = req.body;

    console.log(`[MOMENTUM AI - GMAIL ENGINE EXTENSION DRAFT STUB]`);
    console.log(`- Requesting email draft assistance for milestone: "${milestoneTitle}"`);
    console.log(`- Current System risk context: ${riskScore}% Risk detected`);

    const draftSubject = `Extension Request / Consultation: CS Milestone Deliverable (${milestoneTitle})`;
    const draftBody = `Dear Professor,

I hope you are having a pleasant week.

I am writing regarding my progress and current academic timeline for the CS project milestone "${milestoneTitle}". 

Currently, our target delivery date is ${currentDeadline}. However, due to recent overlapping project demands and challenging design adjustments, I am spending additional effort resolving core components. To ensure my submission meets the highest academic standard, I would like to kindly inquire if a brief extension of 2 to 3 days would be feasible.

If so, I would be happy to discuss a revised schedule or project roadmap during your upcoming student office hours.

Thank you very much for your guidance, understanding, and academic support.

Sincerely,
Student Student (Id: 2026-MOMENTUM)`;

    res.json({
      success: true,
      subject: draftSubject,
      body: draftBody,
      draftedAt: new Date().toISOString()
    });
  });

  // 8. Heatmap generator: Isolated per active user
  // Generates 28 days of risk heatmap beginning from REFERENCE_DATE (2026-06-22)
  app.get("/api/heatmap-analysis", async (req: Request, res: Response) => {
    try {
      const start = new Date(REFERENCE_DATE);
      const dayData = [];
      const activeUserId = getUserId(req);

      // Filter projects associated to the user from Firestore
      const projectsSnap = await db.collection("projects").where("userId", "==", activeUserId).get();
      const userProjects: any[] = [];
      projectsSnap.forEach(doc => {
        userProjects.push(mapDocData(doc.data()));
      });

      // Assemble user active milestones
      const allMilestones: { milestone: Milestone; risk: RiskResult; projectTitle: string }[] = [];
      userProjects.forEach(p => {
        p.milestones.forEach((m: any) => {
          if (m.status !== "completed") {
            allMilestones.push({
              milestone: m,
              risk: m.risk,
              projectTitle: p.title
            });
          }
        });
      });

      for (let i = 0; i < 28; i++) {
        const currentDay = new Date(start);
        currentDay.setDate(start.getDate() + i);
        const currentDayStr = currentDay.toISOString().split("T")[0];

        let dailyWorkloadHours = 0;
        let tasksDueCount = 0;
        let maxRiskValue = 0;

        const tasksDueList: any[] = [];
        const tasksActiveList: any[] = [];

        allMilestones.forEach(({ milestone: m, risk, projectTitle }) => {
          const dDate = new Date(m.deadline);
          dDate.setHours(0,0,0,0);
          
          const evalDiff = dDate.getTime() - currentDay.getTime();
          const evalDaysRemaining = Math.ceil(evalDiff / (1000 * 60 * 60 * 24));

          const taskBrief = {
            id: m.id,
            title: m.title,
            projectTitle,
            status: m.status,
            estimatedHours: m.estimatedHours,
            riskScore: risk ? risk.score : 20,
            summary: risk ? risk.summaryText : "Pending recalculation"
          };

          if (evalDaysRemaining === 0) {
            tasksDueCount++;
            tasksDueList.push(taskBrief);
          }

          // Overlapping active contribution window (falls within 5 days before task deadline)
          if (evalDaysRemaining >= 0 && evalDaysRemaining <= 4) {
            dailyWorkloadHours += (m.estimatedHours / Math.max(1, evalDaysRemaining + 1));
            if (risk && risk.score > maxRiskValue) {
              maxRiskValue = risk.score;
            }
            tasksActiveList.push(taskBrief);
          }
        });

        // Calibrate aggregate score
        let score = 0;
        if (tasksDueCount > 0) {
          score = Math.max(40, maxRiskValue);
        } else if (dailyWorkloadHours > 0) {
          score = Math.min(Math.round(dailyWorkloadHours * 7), 85);
        }

        let category: "green" | "yellow" | "red" = "green";
        if (score > 60) {
          category = "red";
        } else if (score > 25) {
          category = "yellow";
        }

        dayData.push({
          date: currentDayStr,
          dayOfWeek: currentDay.toLocaleDateString("en-US", { weekday: "short" }),
          dayOfMonth: currentDay.getDate(),
          workloadHours: Math.round(dailyWorkloadHours * 10) / 10,
          tasksDue: tasksDueCount,
          aggregateScore: score,
          category,
          tasksDueList,
          tasksActiveList
        });
      }

      res.json(dayData);
    } catch (err: any) {
      console.error("Error generating heatmap analysis:", err);
      res.status(500).json({ error: "Failed to generate heatmap analysis", details: err.message });
    }
  });

  // ----------------------------------------------------
  // VITE DEV OR PROD MIDDLEWARE CONFIGURATION
  // ----------------------------------------------------
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("[MOMENTUM AI] Mounted Vite Dev Middleware");
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("[MOMENTUM AI] Serving Static Production Dist directory");
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[MOMENTUM AI] Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(err => {
  console.error("[MOMENTUM AI] Server startup failed:", err);
});
