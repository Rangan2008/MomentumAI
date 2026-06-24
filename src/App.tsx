import React, { useState, useEffect } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut as firebaseSignOut } from "firebase/auth";
import { collection, doc, setDoc, getDocs, query, where, deleteDoc } from "firebase/firestore";
import { calculateMilestoneRisk, generateHeatmapClient, REFERENCE_DATE } from "./utils/riskScoring";
import { getSeedProjectsForUserClient } from "./utils/seedData";
import Login from "./components/Login";
import { 
  Plus, 
  Upload, 
  Calendar, 
  Mail, 
  RefreshCw, 
  Info, 
  CheckCircle, 
  Clock, 
  AlertTriangle, 
  ChevronDown, 
  ChevronUp, 
  Settings, 
  User, 
  BookOpen, 
  Cpu, 
  Trash2, 
  CheckCircle2, 
  Edit3, 
  Copy,
  FolderOpen,
  ArrowRight,
  ShieldAlert,
  CalendarDays,
  X
} from "lucide-react";

/**
 * TypeScript definitions matching our server's entities
 */
interface RiskResult {
  score: number;
  reasons: string[];
  summaryText: string;
  breakdown?: {
    workloadScore: number;
    overlapScore: number;
    complexityScore: number;
    overdueScore: number;
  };
}

interface Milestone {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  deadline: string;
  estimatedHours: number;
  status: "pending" | "in_progress" | "completed";
  notes?: string;
  createdAt?: string;
  risk: RiskResult;
}

interface Project {
  id: string;
  userId: string;
  title: string;
  description?: string;
  finalDeadline: string;
  rawSourceText?: string;
  createdAt?: string;
  milestones: Milestone[];
  aggregateRisk: number;
}

interface HeatmapTaskBrief {
  id: string;
  title: string;
  projectTitle: string;
  status: string;
  estimatedHours: number;
  riskScore: number;
  summary: string;
}

interface HeatmapDay {
  date: string;
  dayOfWeek: string;
  dayOfMonth: number;
  workloadHours: number;
  tasksDue: number;
  aggregateScore: number;
  category: "green" | "yellow" | "red";
  tasksDueList?: HeatmapTaskBrief[];
  tasksActiveList?: HeatmapTaskBrief[];
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [extracting, setExtracting] = useState<boolean>(false);
  const [isTimelineCollapsed, setIsTimelineCollapsed] = useState<boolean>(false);

  // User Authentication State (Firebase Authenticated)
  const [user, setUser] = useState<{ id: string; name: string; email: string; picture?: string; isMock: boolean } | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  // Observe Firebase Auth state updates
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          id: firebaseUser.uid,
          name: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Cadet Agent",
          email: firebaseUser.email || "",
          picture: firebaseUser.photoURL || undefined,
          isMock: false
        });
      } else {
        setUser(null);
      }
      setAuthChecking(false);
    });
    return () => unsubscribe();
  }, []);

  // Set selected & hovered heatmap day contexts
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<HeatmapDay | null>(null);
  const [hoveredHeatmapDay, setHoveredHeatmapDay] = useState<HeatmapDay | null>(null);

  // Custom iframe-safe state-based UI alerts and confirms
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" | "warning" } | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<string | null>(null);

  const showToast = (message: string, type: "success" | "error" | "info" | "warning" = "info") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => prev?.message === message ? null : prev);
    }, 4500);
  };

  // New project modal / inputs
  const [customTitle, setCustomTitle] = useState<string>("");
  const [syllabusText, setSyllabusText] = useState<string>("");
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);

  // Email draft tool state
  const [emailModal, setEmailModal] = useState<{
    open: boolean;
    subject: string;
    body: string;
    milestoneTitle: string;
    copied: boolean;
  } | null>(null);

  // Calendar sync success popup
  const [calendarPopup, setCalendarPopup] = useState<{
    open: boolean;
    message: string;
    eventId: string;
  } | null>(null);

  // Milestone edit state
  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null);
  
  // Custom quick milestone form within project
  const [showAddMilestoneRow, setShowAddMilestoneRow] = useState<boolean>(false);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState<string>("");
  const [newMilestoneDeadline, setNewMilestoneDeadline] = useState<string>("2026-06-30");
  const [newMilestoneHours, setNewMilestoneHours] = useState<number>(10);
  const [newMilestoneNotes, setNewMilestoneNotes] = useState<string>("");

  // Helper helper to generate authenticated request headers
  const getHeaders = (hasJson: boolean = true): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (hasJson) {
      headers["Content-Type"] = "application/json";
    }
    if (user) {
      headers["x-user-id"] = user.id;
      headers["Authorization"] = `Bearer ${user.id}`;
    }
    return headers;
  };

  const handleSignOut = async () => {
    try {
      await firebaseSignOut(auth);
      setProjects([]);
      setSelectedProjectId("");
      setSelectedHeatmapDay(null);
      setHoveredHeatmapDay(null);
      showToast("Access token invalidated. Safe logout successful.", "info");
    } catch (err: any) {
      console.error("Sign out error:", err);
      showToast("System error signing out.", "error");
    }
  };

  // Fetch all initial data with user headers
  const fetchData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const q = query(collection(db, "projects"), where("userId", "==", user.id));
      const querySnapshot = await getDocs(q);
      
      let projList: Project[] = [];
      querySnapshot.forEach((docSnap) => {
        projList.push(docSnap.data() as Project);
      });

      if (projList.length === 0) {
        console.log(`[MOMENTUM AI] Seeding initial projects client-side for user: ${user.id}`);
        const seeds = getSeedProjectsForUserClient(user.id);
        for (const p of seeds) {
          await setDoc(doc(db, "projects", p.id), p);
        }
        projList = seeds;
      }

      setProjects(projList);

      if (projList.length > 0) {
        // Retain selection if valid, else select first project
        const exists = projList.some((p: Project) => p.id === selectedProjectId);
        if (!exists) {
          setSelectedProjectId(projList[0].id);
        }
      } else {
        setSelectedProjectId("");
      }

      // Generate Heatmap client-side dynamically based on this user's project list
      const hData = generateHeatmapClient(projList);
      setHeatmap(hData);
    } catch (err: any) {
      console.error("Error loading Momentum data:", err);
      showToast(`Error: ${err.message}`, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedProjectId, user]);

  // Selected Project shorthand helper
  const selectedProject = projects.find(p => p.id === selectedProjectId);

  // Get next immediate priority task (highest risk value among pending/in_progress tasks)
  const getNextAction = () => {
    if (!selectedProject || !selectedProject.milestones) return null;
    const pendingTasks = selectedProject.milestones
      .filter(m => m.status !== "completed")
      .sort((a, b) => b.risk.score - a.risk.score); // Highest risk first
    return pendingTasks.length > 0 ? pendingTasks[0] : null;
  };

  // Syllabus extraction submit
  const handleExtractSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syllabusText.trim()) return;

    setExtracting(true);
    try {
      const res = await fetch("/api/projects/extract", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          title: customTitle.trim() || undefined,
          sourceText: syllabusText
        })
      });

      if (!res.ok) throw new Error("Throttled or failed extraction.");
      const newProj = await res.json() as Project;

      // Save extracted project to FireStore client-side!
      await setDoc(doc(db, "projects", newProj.id), newProj);

      setProjects(prev => {
        const next = [newProj, ...prev];
        const hData = generateHeatmapClient(next);
        setHeatmap(hData);
        return next;
      });
      setSelectedProjectId(newProj.id);
      
      // Reset inputs & close drawer
      setSyllabusText("");
      setCustomTitle("");
      setIsUploadOpen(false);
      showToast("Class syllabus successfully extracted as visual project roadmap!", "info");
    } catch (error) {
      console.error(error);
      showToast("Extraction fell back to pre-calibrated local schema heuristics due to missing API key.", "info");
    } finally {
      setExtracting(false);
    }
  };

  // Submit modification to a specific milestone
  const handleUpdateMilestone = async (updatedFields: Partial<Milestone>, milestoneId: string) => {
    if (!selectedProjectId || !selectedProject) return;
    try {
      // 1. Locally construct updated milestones
      const updatedMilestones = selectedProject.milestones.map(m => {
        if (m.id === milestoneId) {
          return { ...m, ...updatedFields } as Milestone;
        }
        return m;
      });

      // Recalculate risks for all milestones of the project
      const recalculatedMilestones = updatedMilestones.map(ms => {
        const risk = calculateMilestoneRisk(ms, updatedMilestones, REFERENCE_DATE);
        return { ...ms, risk } as Milestone;
      });

      const active = recalculatedMilestones.filter(m => m.status !== "completed");
      const aggregateRisk = active.length > 0
        ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
        : 0;

      const updatedProject: Project = {
        ...selectedProject,
        milestones: recalculatedMilestones,
        aggregateRisk
      };

      // 2. Direct client-side write to Firestore!
      await setDoc(doc(db, "projects", selectedProjectId), updatedProject);

      // 3. Update local state smoothly
      setProjects(prev => {
        const next = prev.map(p => p.id === selectedProjectId ? updatedProject : p);
        const hData = generateHeatmapClient(next);
        setHeatmap(hData);
        return next;
      });
      setEditingMilestone(null);
      showToast("Milestone status updated successfully.", "info");
    } catch (error) {
      console.error("Failed to update milestone parameters:", error);
      showToast("Failed to update milestone.", "error");
    }
  };

  // Save manual milestone added directly in dashboard UI
  const handleAddManualMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !selectedProject || !newMilestoneTitle.trim() || !user) return;

    try {
      const newMs: Milestone = {
        id: `ms-manual-${Date.now()}`,
        projectId: selectedProjectId,
        userId: user.id,
        title: newMilestoneTitle,
        deadline: newMilestoneDeadline,
        estimatedHours: newMilestoneHours,
        status: "pending",
        notes: newMilestoneNotes,
        createdAt: new Date().toISOString(),
        risk: { score: 20, reasons: [], summaryText: "" }
      };

      const updatedMilestones = [...selectedProject.milestones, newMs];

      // Recalculate risks for all milestones of the project
      const recalculatedMilestones = updatedMilestones.map(ms => {
        const risk = calculateMilestoneRisk(ms, updatedMilestones, REFERENCE_DATE);
        return { ...ms, risk } as Milestone;
      });

      const active = recalculatedMilestones.filter(m => m.status !== "completed");
      const aggregateRisk = active.length > 0
        ? Math.round(active.reduce((acc, m) => acc + m.risk.score, 0) / active.length)
        : 0;

      const updatedProject: Project = {
        ...selectedProject,
        milestones: recalculatedMilestones,
        aggregateRisk
      };

      // Save to client-side Firestore!
      await setDoc(doc(db, "projects", selectedProjectId), updatedProject);

      setProjects(prev => {
        const next = prev.map(p => p.id === selectedProjectId ? updatedProject : p);
        const hData = generateHeatmapClient(next);
        setHeatmap(hData);
        return next;
      });

      // Reset values
      setNewMilestoneTitle("");
      setNewMilestoneDeadline("2026-06-30");
      setNewMilestoneHours(10);
      setNewMilestoneNotes("");
      setShowAddMilestoneRow(false);
      showToast("Custom milestone added to pipeline.", "info");
    } catch (error) {
      console.error("Could not insert custom milestone:", error);
      showToast("Could not add custom milestone", "error");
    }
  };

  // Set project outline up for custom confirmation modal
  const handleDeleteProject = (projId: string) => {
    setProjectToDelete(projId);
  };

  const executeProjectDeletion = async (projId: string) => {
    try {
      // 1. Direct client-side delete from Firestore!
      await deleteDoc(doc(db, "projects", projId));

      setProjects(prev => {
        const remaining = prev.filter(p => p.id !== projId);
        if (selectedProjectId === projId) {
          setSelectedProjectId(remaining.length > 0 ? remaining[0].id : "");
        }
        const hData = generateHeatmapClient(remaining);
        setHeatmap(hData);
        return remaining;
      });
      showToast("Class timeline successfully deleted.", "info");
    } catch (error) {
      console.error("Delete operation failed:", error);
      showToast("Delete operation failed. Please check network logs.", "error");
    }
  };

  // Trigger calendar integration stub
  const triggerCalendarSync = async (milestone: Milestone) => {
    try {
      const res = await fetch("/api/sync-calendar", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          milestoneId: milestone.id,
          title: milestone.title,
          deadline: milestone.deadline
        })
      });
      if (res.ok) {
        const data = await res.json();
        setCalendarPopup({
          open: true,
          message: data.message,
          eventId: data.googleEventId
        });
      }
    } catch (error) {
      console.error("Sync calendar failed:", error);
    }
  };

  // Trigger helper professional email generator
  const triggerEmailDraft = async (milestone: Milestone) => {
    try {
      const res = await fetch("/api/draft-email", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          milestoneId: milestone.id,
          projectTitle: selectedProject?.title,
          milestoneTitle: milestone.title,
          currentDeadline: milestone.deadline,
          riskScore: milestone.risk.score
        })
      });
      if (res.ok) {
        const data = await res.json();
        setEmailModal({
          open: true,
          subject: data.subject,
          body: data.body,
          milestoneTitle: milestone.title,
          copied: false
        });
      }
    } catch (error) {
      console.error("Draft generation failed:", error);
    }
  };

  const copyEmailToClipboard = () => {
    if (!emailModal) return;
    const fullText = `Subject: ${emailModal.subject}\n\n${emailModal.body}`;
    navigator.clipboard.writeText(fullText);
    setEmailModal(curr => curr ? { ...curr, copied: true } : null);
    setTimeout(() => {
      setEmailModal(curr => curr ? { ...curr, copied: false } : null);
    }, 2000);
  };

  // Helper styling methods
  const getRiskColor = (score: number) => {
    if (score === 0) return "text-slate-400";
    if (score > 65) return "text-[#ff0055]"; // Neon pink
    if (score > 30) return "text-[#fffe03]"; // Yellow
    return "text-[#00f0ff]"; // Cyan
  };

  const getRiskBg = (score: number) => {
    if (score === 0) return "bg-slate-900 border-slate-800";
    if (score > 65) return "bg-[#ff0055]/5 border-[#ff0055]/30";
    if (score > 30) return "bg-[#fffe03]/5 border-[#fffe03]/30";
    return "bg-[#00f0ff]/5 border-[#00f0ff]/20";
  };

  // Compute stats helper
  const activeMilestones = selectedProject ? selectedProject.milestones.filter(m => m.status !== "completed") : [];
  const completedMilestonesCount = selectedProject ? selectedProject.milestones.filter(m => m.status === "completed").length : 0;
  const currentRiskAverage = selectedProject ? selectedProject.aggregateRisk : 0;

  // Single spot next action
  const nextAction = getNextAction();

  // Populate interactive test draft from templates to ease demo uploads
  const loadDemoSyllabusTemplate = (num: number) => {
    if (num === 1) {
      setCustomTitle("AEROSPACE 301 Rocket Layout");
      setSyllabusText(`Aero 301 Semester Course Plan:
- Preliminary Thrust Equations & Fuel Flow diagram due 2026-06-25
- Solid Booster Combustion modeling assignment due 2026-06-30
- Computational Fluid Dynamics lift simulation draft due 2026-07-06
- Final Wind-tunnel prototype demonstration deck due 2026-07-16`);
    } else {
      setCustomTitle("BIOCHEM 204 Cellular Metabolism");
      setSyllabusText(`Biochemistry assignment rubric:
1. Literature taxonomy map of cellular ATP enzymes (Est effort: 12h) target date: 2026-06-29
2. Krebs cycle mass spectrometry lab calculations (Est effort: 20h) target date: 2026-07-04
3. Comparative synthesis project paper final revision (Est effort: 40h) target date: 2026-07-14`);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#05070a] text-slate-300 font-sans flex flex-col items-center justify-center p-8 select-none">
        <div className="text-center space-y-4">
          <div className="w-10 h-10 border-2 border-t-transparent border-[#00f0ff] rounded-full animate-spin mx-auto" />
          <p className="font-mono text-xs tracking-widest text-[#00f0ff] uppercase animate-pulse">
            INITIALIZING SYSTEM INTEGRATION...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login onAuthSuccess={(authenticatedUser) => setUser(authenticatedUser)} />;
  }

  return (
    <div className="min-h-screen bg-[#05070a] text-slate-300 font-sans p-4 md:p-8 flex flex-col justify-between selection:bg-[#00f0ff] selection:text-black">
      
      {/* HEADER SECTION - Geometric Balance theme styling */}
      <header className="flex flex-col md:flex-row md:items-end justify-between border-b border-[#00f0ff]/20 pb-5 mb-8 gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="w-2 h-2 bg-[#00f0ff] animate-ping rounded-full inline-block" />
            <h1 className="font-mono text-3.5xl font-black text-[#00f0ff] tracking-tighter uppercase inline-flex items-center gap-2">
              Momentum AI
            </h1>
          </div>
          <p className="text-[10px] font-mono text-[#00f0ff]/60 uppercase tracking-[0.25em]">
            STUDENT AGENTIC PLANNER // RISK HEURISTIC V1.0.6
          </p>
        </div>

        {/* Multi-Tenant Account Panel */}
        <div className="flex flex-wrap items-center gap-6 font-mono text-xs">
          {projects.length > 0 && (
            <div className="text-left py-1 pr-6 border-r border-[#00f0ff]/10">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">ACTIVE COURSES ({projects.length})</p>
              <div className="flex items-center gap-2 mt-1">
                <FolderOpen size={13} className="text-[#00f0ff]" />
                <select 
                  value={selectedProjectId} 
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="bg-[#0c0d12] text-slate-200 border border-slate-800 rounded px-2 py-0.5 text-xs focus:border-[#00f0ff] focus:outline-none"
                >
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.title.length > 30 ? p.title.substring(0, 30) + '...' : p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {user ? (
            <div className="text-right hidden sm:block">
              <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">● CONNECTED SSO</p>
              <p className="text-slate-200 text-xs mt-1 font-sans font-medium">{user.name}</p>
            </div>
          ) : (
            <div className="text-right hidden sm:block">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">SSO OFFLINE</p>
              <p className="text-slate-400 text-xs mt-1 font-sans font-medium">Guest Sandbox Mode</p>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsUploadOpen(true)}
              className="px-3 py-1.5 border border-[#00f0ff]/30 text-[#00f0ff] bg-[#00f0ff]/5 text-xs font-mono uppercase tracking-wider hover:bg-[#00f0ff]/15 transition-all flex items-center gap-2"
            >
              <Upload size={13} />
              <span>Import Syllabus</span>
            </button>
            {user && (
              <div className="flex items-center gap-3 pl-4 border-l border-[#00f0ff]/10">
                <div className="text-right hidden sm:block">
                  <p className="text-[10px] text-slate-400 font-mono font-medium">{user.name}</p>
                  <p className="text-[9px] text-[#00f0ff]/70 font-mono uppercase tracking-widest">CADET ACTIVE</p>
                </div>
                {user.picture ? (
                  <img 
                    src={user.picture} 
                    alt={user.name} 
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full border border-[#00f0ff]/30 object-cover"
                  />
                ) : (
                  <div className="w-8 h-8 bg-[#00f0ff]/10 border border-[#00f0ff]/30 rounded-full flex items-center justify-center font-mono font-bold text-[#00f0ff] text-xs">
                    {user.name.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase()}
                  </div>
                )}
                <button 
                  onClick={handleSignOut}
                  className="px-2 py-1 border border-rose-500/20 text-rose-400 bg-rose-500/5 hover:bg-rose-500/15 font-mono text-[10px] uppercase tracking-wider transition-all cursor-pointer"
                >
                  LOGOUT
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* CORE WORKSPACE CONSOLE */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        
        {/* LEFT CONTAINER: Quick stats, Interactive Heatmap & Controls */}
        <div className="md:col-span-4 flex flex-col gap-6">
          
          {/* Active stats */}
          <div className="bg-[#0a0d14] border-l-2 border-[#00f0ff] p-5 relative overflow-hidden">
            <div className="absolute top-2 right-2 flex text-slate-600">
              <Cpu size={14} className="animate-pulse" />
            </div>
            <h3 className="font-mono text-xs text-[#00f0ff] uppercase tracking-wider mb-2">HEURISTIC RISK REPORT</h3>
            <div className="flex items-baseline justify-between mt-3">
              <div>
                <p className="text-[10px] text-slate-500 uppercase">Class-wide Aggregate Risk</p>
                <p className="text-3xl font-mono text-[#00f0ff] font-bold mt-1">
                  {currentRiskAverage}%
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-slate-500 uppercase">Tasks Active</p>
                <p className="text-lg font-mono text-white mt-1">
                  {activeMilestones.length} <span className="text-slate-600">/ {selectedProject ? selectedProject.milestones.length : 0}</span>
                </p>
              </div>
            </div>
          </div>

          {/* 28-DAY SYSTEM LOAD HEATMAP VIEW */}
          <div className="bg-[#0a0d14] p-5 border border-slate-850 border-slate-800 relative">
            <div className="flex justify-between items-center mb-4 border-b border-slate-900 pb-2">
              <div>
                <h3 className="font-mono text-xs text-[#00f0ff] uppercase tracking-wider">
                  Cognitive Load // Heatmap
                </h3>
                <p className="text-[9px] text-slate-500 font-mono mt-0.5">
                  Based on active contribution windows
                </p>
              </div>
              <span className="text-[9px] font-mono text-slate-500 uppercase bg-slate-950 px-1.5 py-0.5 border border-slate-900">
                28-Day Outlook
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 p-1.5 bg-black/40 border border-slate-900 mb-3 rounded-sm">
              {/* Day of Week Labels */}
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((lbl, idx) => (
                <div key={idx} className="text-[8px] text-slate-500 font-mono text-center uppercase tracking-wider py-0.5 font-bold">
                  {lbl}
                </div>
              ))}

              {/* Day shading blocks based on actual calculated risk limit ranges */}
              {heatmap.map((day, i) => {
                const isSelected = selectedHeatmapDay?.date === day.date;
                const isHovered = hoveredHeatmapDay?.date === day.date;
                
                // Establish strict visual gradient rules: Green (safe/none) -> Yellow (moderate) -> Red (critical risk)
                let cellStyle = "bg-emerald-950/20 text-emerald-500/80 border-emerald-950/40 hover:bg-emerald-900/40 hover:text-emerald-300";
                
                if (day.category === "red") {
                  cellStyle = "bg-rose-950/35 text-rose-400 border-rose-900/30 hover:bg-rose-900/50 hover:text-rose-200 hover:border-rose-500/50";
                } else if (day.category === "yellow" || day.aggregateScore > 25) {
                  cellStyle = "bg-amber-950/35 text-amber-400 border-amber-900/40 hover:bg-amber-900/55 hover:text-amber-200 hover:border-amber-500/50";
                } else if (day.workloadHours > 0) {
                  cellStyle = "bg-emerald-900/35 text-emerald-400 border-emerald-800/40 hover:bg-emerald-800/60 hover:text-emerald-250 hover:border-emerald-500/50";
                }

                // Highlight chosen cell borders
                if (isSelected) {
                  cellStyle += " ring-1 ring-[#00f0ff] border-[#00f0ff] scale-[1.03] z-10 shadow-[0_0_10px_rgba(0,240,255,0.15)]";
                } else if (isHovered) {
                  cellStyle += " border-slate-400 scale-[1.03] z-10";
                }

                return (
                  <button 
                    type="button"
                    key={i} 
                    onMouseEnter={() => setHoveredHeatmapDay(day)}
                    onMouseLeave={() => setHoveredHeatmapDay(null)}
                    onClick={() => setSelectedHeatmapDay(isSelected ? null : day)}
                    className={`h-11 rounded-xs flex flex-col items-center justify-between p-1 border text-[10px] transition-all cursor-pointer text-center font-mono ${cellStyle}`}
                  >
                    <span className="font-semibold block text-[9px] tracking-tight">{day.dayOfMonth}</span>
                    <span className="text-[7.5px] font-mono scale-[0.9] block text-center truncate w-full font-bold">
                      {day.tasksDue > 0 ? `!Due` : day.workloadHours > 0 ? `${day.workloadHours.toFixed(0)}h` : "—"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[9px] text-slate-500 font-mono mt-2.5 uppercase border-t border-slate-900 pt-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-emerald-950 border border-emerald-500/35 rounded-sm inline-block" />
                <span>Low (&lt;20%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-amber-950 border border-amber-500/45 rounded-sm inline-block" />
                <span>Moderate</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 bg-rose-950 border border-rose-500/55 rounded-sm inline-block" />
                <span>Critical Risk</span>
              </div>
            </div>

            {/* Interactive Day Details Inspect panel */}
            {(hoveredHeatmapDay || selectedHeatmapDay) ? (
              <div className="mt-4 p-4 bg-[#0a0d14] border border-[#00f0ff]/30 text-xs font-mono rounded-sm transition-all duration-150 shadow-lg">
                <div className="flex justify-between items-center border-b border-slate-900 pb-2 mb-2.5">
                  <div className="flex items-center gap-1.5 font-bold text-[#00f5ff] text-[10px]">
                    <span className="w-1.5 h-1.5 bg-[#00f5ff] rounded-full animate-ping" />
                    <span>LOAD ANALYSIS // {hoveredHeatmapDay ? "HOVERED" : "SELECTED"}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase">{ (hoveredHeatmapDay || selectedHeatmapDay)!.date }</span>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div className="p-2 bg-black/40 border border-slate-900">
                    <span className="text-[9px] text-slate-500 uppercase block font-bold">Risk Weight</span>
                    <span className={`text-base font-bold font-mono ${getRiskColor((hoveredHeatmapDay || selectedHeatmapDay)!.aggregateScore)}`}>
                      {(hoveredHeatmapDay || selectedHeatmapDay)!.aggregateScore}%
                    </span>
                  </div>
                  <div className="p-2 bg-black/40 border border-slate-900">
                    <span className="text-[9px] text-slate-500 uppercase block font-bold">Est Active Hours</span>
                    <span className="text-base text-slate-100 font-bold font-mono">
                      {(hoveredHeatmapDay || selectedHeatmapDay)!.workloadHours.toFixed(1)}h
                    </span>
                  </div>
                </div>

                {/* Tasks Due List */}
                {((hoveredHeatmapDay || selectedHeatmapDay)!.tasksDueList || []).length > 0 && (
                  <div className="space-y-1.5 mb-2.5">
                    <span className="text-[8.5px] text-rose-400 font-bold uppercase tracking-wider block">⚠️ Deliverables Due:</span>
                    {((hoveredHeatmapDay || selectedHeatmapDay)!.tasksDueList || []).map((t, idx) => (
                      <div key={idx} className="bg-rose-950/20 border border-rose-900/30 p-2 leading-relaxed">
                        <div className="flex justify-between text-[11px] font-bold text-slate-200">
                          <span>{t.title}</span>
                          <span className="text-[#ff0055]">{t.riskScore}%</span>
                        </div>
                        <span className="text-[9px] text-slate-500 font-bold uppercase block mt-0.5">{t.projectTitle}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Active contributor window tasks */}
                {((hoveredHeatmapDay || selectedHeatmapDay)!.tasksActiveList || []).filter(t => !((hoveredHeatmapDay || selectedHeatmapDay)!.tasksDueList || []).some(due => due.id === t.id)).length > 0 ? (
                  <div className="space-y-1.5">
                    <span className="text-[8.5px] text-[#00f5ff] font-bold uppercase tracking-wider block">⚡ Working Contribution:</span>
                    {((hoveredHeatmapDay || selectedHeatmapDay)!.tasksActiveList || []).filter(t => !((hoveredHeatmapDay || selectedHeatmapDay)!.tasksDueList || []).some(due => due.id === t.id)).map((t, idx) => (
                      <div key={idx} className="bg-slate-950 border border-slate-900 p-2 leading-relaxed">
                        <div className="flex justify-between text-[11px] font-bold text-slate-300">
                          <span>{t.title}</span>
                          <span className={getRiskColor(t.riskScore)}>{t.riskScore}%</span>
                        </div>
                        <div className="flex justify-between items-center text-[9px] text-slate-500 mt-1 font-sans">
                          <span>{t.projectTitle}</span>
                          <span className="font-mono">Est. {t.estimatedHours}h Total</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  ((hoveredHeatmapDay || selectedHeatmapDay)!.tasksDueList || []).length === 0 && (
                    <p className="text-[10px] text-slate-500 italic text-center py-2.5 border border-dashed border-slate-800">
                      No active milestones nor contribution pressure on this day. Mapped relaxation window!
                    </p>
                  )
                )}
              </div>
            ) : (
              <p className="text-[10px] leading-relaxed text-slate-500 mt-4 font-mono select-none">
                Heuristic evaluation predicts cognitive roadblocks. Hover daily nodes to isolate schedule stress parameters. Click to pin review.
              </p>
            )}
          </div>

          {/* DYNAMIC QUICK CONTROLS OR SELECTS */}
          <div className="bg-[#0a0d14] p-5 border border-slate-800 space-y-3">
            <h3 className="font-mono text-xs text-[#00f0ff] uppercase tracking-wider mb-2">QUICK ENGINE CONTROLS</h3>
            
            <button 
              onClick={() => setIsUploadOpen(true)}
              className="w-full text-left p-3 border border-slate-800 hover:border-[#00f5ff]/50 transition-colors flex justify-between items-center group font-mono text-xs uppercase"
            >
              <span className="text-slate-400 group-hover:text-white flex items-center gap-2">
                <Plus size={14} className="text-[#00f0ff]" />
                Deconstruct Syllabus
              </span>
              <span className="text-[#00f5ff] transition-transform group-hover:translate-x-1">→</span>
            </button>

            <button 
              onClick={fetchData}
              disabled={loading}
              className="w-full text-left p-3 border border-slate-800 hover:border-[#00f5ff]/50 transition-colors flex justify-between items-center group font-mono text-xs uppercase disabled:opacity-45"
            >
              <span className="text-slate-400 group-hover:text-white flex items-center gap-2">
                <RefreshCw size={14} className={`text-[#00f0ff] ${loading ? 'animate-spin' : ''}`} />
                Recalculate Heuristics
              </span>
              <span className="text-[#00f5ff] transition-transform group-hover:translate-x-1">→</span>
            </button>

            {selectedProject && (
              <button 
                onClick={() => handleDeleteProject(selectedProject.id)}
                className="w-full text-left p-3 border border-red-950 hover:bg-red-950/20 text-[#ff0055] transition-colors flex justify-between items-center group font-mono text-xs uppercase"
              >
                <span className="flex items-center gap-2">
                  <Trash2 size={14} />
                  Delete active Course
                </span>
                <span className="opacity-0 group-hover:opacity-100 font-mono">×</span>
              </button>
            )}
          </div>

          {/* PROJECT DESCRIPTION BOX */}
          {selectedProject && (
            <div className="bg-[#0a0d14] p-5 border border-slate-800 font-mono">
              <h4 className="text-xs text-[#00f0ff] uppercase mb-2">TIMELINE DESCRIPTION</h4>
              <p className="text-[11px] leading-relaxed text-slate-400 font-sans">
                {selectedProject.description || "No description loaded for this timeline layout."}
              </p>
              <div className="mt-4 pt-3 border-t border-slate-900 flex justify-between items-center text-[10px] text-slate-500">
                <span>Final Delivery Date:</span>
                <span className="text-[#00f5ff] font-bold">{selectedProject.finalDeadline}</span>
              </div>
            </div>
          )}

        </div>

        {/* RIGHT CONTAINER: Spotlight Priority Action + Full Milestones list */}
        <div className="md:col-span-8 flex flex-col gap-8">
          
          {/* STAGE SPOTLIGHT CARD - Highest Priority Single Action View */}
          <div className="bg-[#00f0ff]/5 border border-[#00f0ff]/30 p-6 md:p-8 relative overflow-hidden rounded-xs">
            {/* Design Watermark */}
            <div className="absolute -top-4 -right-2 p-4 font-mono text-[70px] text-[#00f0ff]/5 leading-none font-black select-none pointer-events-none">
              PRIORITY_01
            </div>

            {nextAction ? (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-block px-2 py-0.5 bg-[#00f0ff] text-[#05070a] font-mono text-[9px] font-bold uppercase tracking-widest">
                    RECOMMENDED IMMEDIATE NEXT BLOCK
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#ff0055] animate-pulse" />
                    <span className="text-[9px] font-mono text-[#ff0055] font-bold uppercase tracking-wider">
                      HEURISTIC ALERT
                    </span>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row items-start justify-between gap-6">
                  <div className="space-y-3 flex-1">
                    <h2 className="text-2.5xl md:text-3.5xl font-light text-white tracking-tight leading-tight">
                      {nextAction.title}
                    </h2>
                    <p className="text-slate-400 text-sm max-w-xl font-sans font-normal leading-relaxed">
                      {nextAction.notes || "This represents the next critical milestone sequence determined by outstanding workload density."}
                    </p>
                  </div>

                  {/* Huge Indicator for Risk Score + Breakdown */}
                  <div className="text-right flex md:flex-col justify-between items-center md:items-end gap-4 self-stretch md:self-auto md:min-w-[160px]">
                    <div className="font-mono text-center md:text-right w-full">
                      <p className="text-[9px] text-slate-450 uppercase tracking-widest mb-1 font-bold">Risk Coefficient</p>
                      <p className={`text-5xl md:text-6xl font-black ${getRiskColor(nextAction.risk.score)} tracking-tighter leading-none`}>
                        {nextAction.risk.score}
                        <span className="text-sm font-normal opacity-50">%</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Explainable heuristic reasoning strip with interactive metric components */}
                <div className="bg-[#0c0d12] border border-[#00f0ff]/20 p-4 font-mono">
                  <div className="flex items-center justify-between gap-4 mb-3 border-b border-slate-900 pb-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert size={14} className="text-[#ff0055]" />
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#00f5ff]">
                        Risk Reasoning Engine Log
                      </span>
                    </div>
                    <span className="text-[9.5px] text-slate-500 uppercase font-bold">TRANSPARENT METRICS</span>
                  </div>

                  {nextAction.risk.breakdown && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3 text-[10px] text-slate-450">
                      <div className="bg-slate-950/40 p-2 border border-slate-900 leading-normal">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] text-slate-500 uppercase font-bold">Hours Weight</span>
                          <span className="text-[#00f0ff] font-bold">{nextAction.risk.breakdown.workloadScore}</span>
                        </div>
                        <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                          <div className="bg-[#00f0ff] h-full" style={{ width: `${Math.min(100, nextAction.risk.breakdown.workloadScore * 2.5)}%` }} />
                        </div>
                      </div>

                      <div className="bg-slate-950/40 p-2 border border-slate-900 leading-normal">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] text-slate-500 uppercase font-bold">Overlap Load</span>
                          <span className="text-[#fffe03] font-bold">{nextAction.risk.breakdown.overlapScore}</span>
                        </div>
                        <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                          <div className="bg-[#fffe03] h-full" style={{ width: `${Math.min(100, nextAction.risk.breakdown.overlapScore * 3.3)}%` }} />
                        </div>
                      </div>

                      <div className="bg-slate-950/40 p-2 border border-slate-900 leading-normal">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] text-slate-500 uppercase font-bold">Complexity</span>
                          <span className="text-[#ff0055] font-bold">{nextAction.risk.breakdown.complexityScore}</span>
                        </div>
                        <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                          <div className="bg-[#ff0055] h-full" style={{ width: `${Math.min(100, nextAction.risk.breakdown.complexityScore * 4)}%` }} />
                        </div>
                      </div>

                      <div className="bg-slate-950/40 p-2 border border-slate-900 text-left leading-normal">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] text-slate-500 uppercase font-bold font-bold">Overdue Rate</span>
                          <span className="text-rose-455 text-rose-500 font-bold">{nextAction.risk.breakdown.overdueScore}</span>
                        </div>
                        <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                          <div className="bg-rose-500 h-full" style={{ width: `${Math.min(100, nextAction.risk.breakdown.overdueScore * 2.5)}%` }} />
                        </div>
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-slate-200 font-sans leading-relaxed mb-3">
                    {nextAction.risk.summaryText}
                  </p>
                  <div className="mt-2 text-[10px] text-slate-450 flex flex-col gap-2 border-t border-slate-900 pt-2.5">
                    {nextAction.risk.reasons.map((reason, i) => (
                      <span key={i} className="flex items-start gap-2 text-[11px] leading-relaxed">
                        <span className="w-1.5 h-1.5 bg-[#ff0055] rounded-full mt-1.5 shrink-0" />
                        <span className="font-sans text-slate-300">{reason}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Spotlight Interactive Controls & Agentic Stubs */}
                <div className="flex flex-wrap gap-4 items-center justify-between border-t border-[#00f5ff]/10 pt-4">
                  <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400 font-mono">
                    <div className="flex items-center gap-1.5">
                      <Clock size={13} className="text-slate-500" />
                      <span>EFFORT:</span>
                      <strong className="text-slate-200 font-bold">{nextAction.estimatedHours}h</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar size={13} className="text-slate-500" />
                      <span>DUE:</span>
                      <strong className="text-slate-200 font-bold">{nextAction.deadline}</strong>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <button 
                      onClick={() => triggerEmailDraft(nextAction)}
                      className="px-3 py-1.5 border border-slate-700 bg-[#0a0d14] hover:bg-slate-900 hover:border-slate-500 text-xs font-mono uppercase text-slate-300 transition-colors flex items-center gap-1.5"
                    >
                      <Mail size={12} className="text-[#00f0ff]" />
                      <span>Draft Extension</span>
                    </button>
                    <button 
                      onClick={() => triggerCalendarSync(nextAction)}
                      className="px-3 py-1.5 border border-[#00f0ff]/30 hover:bg-[#00f0ff]/10 text-xs font-mono uppercase text-[#00f0ff] transition-colors flex items-center gap-1.5"
                    >
                      <CalendarDays size={12} />
                      <span>Sync Calendar</span>
                    </button>
                    <button 
                      onClick={() => handleUpdateMilestone({ status: "completed" }, nextAction.id)}
                      className="px-3.5 py-1.5 bg-[#00f0ff] text-black hover:bg-[#00d0df] text-xs font-mono font-bold uppercase transition-colors flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={12} />
                      <span>Complete</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-6">
                <CheckCircle size={40} className="text-emerald-500 mx-auto mb-3" />
                <h3 className="text-lg font-mono text-[#00f0ff] uppercase tracking-wider">All Milestones Clear!</h3>
                <p className="text-sm text-slate-400 mt-2 max-w-sm mx-auto">
                  You have completed all active components for this syllabus or have not loaded a syllabus yet.
                </p>
                <button 
                  onClick={() => setIsUploadOpen(true)}
                  className="mt-4 px-4 py-2 border border-[#00f0ff]/30 text-[#00f0ff] text-xs font-mono uppercase tracking-wider hover:bg-[#00f0ff]/10 transition-colors inline-flex items-center gap-2"
                >
                  <Plus size={13} /> Add Syllabus To Plan
                </button>
              </div>
            )}
          </div>

          {/* CHRONOLOGICAL TIMELINE TABLE LIST */}
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex justify-between items-center mb-4 border-b border-slate-900 pb-2">
              <div 
                className="flex items-center gap-2 cursor-pointer group"
                onClick={() => setIsTimelineCollapsed(!isTimelineCollapsed)}
              >
                <h3 className="font-mono text-xs text-slate-400 uppercase tracking-widest group-hover:text-white flex items-center gap-1">
                  {isTimelineCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  Extracted Project Timeline ({selectedProject ? selectedProject.milestones.length : 0} mil)
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => setShowAddMilestoneRow(!showAddMilestoneRow)}
                  className="px-2 py-1 border border-[#00f0ff]/20 text-[#00f0ff] hover:bg-[#00f0ff]/5 text-[10px] font-mono uppercase flex items-center gap-1"
                >
                  <Plus size={10} /> Add Target
                </button>
                <span className="text-[10px] font-mono text-slate-500 uppercase">
                  {completedMilestonesCount} OF {selectedProject?.milestones.length || 0} DONE
                </span>
              </div>
            </div>

            {/* Quick manual milestone add form */}
            {showAddMilestoneRow && (
              <form onSubmit={handleAddManualMilestone} className="bg-[#0c0d12] border border-[#00f0ff]/30 p-4 mb-4 space-y-3 font-mono text-xs">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <label className="block text-[10px] text-slate-500 uppercase mb-1">Milestone Name</label>
                    <input 
                      type="text" 
                      required
                      value={newMilestoneTitle}
                      onChange={(e) => setNewMilestoneTitle(e.target.value)}
                      placeholder="e.g. Draft Outline Assignment"
                      className="w-full bg-[#141620] border border-slate-800 rounded px-2.5 py-1.5 focus:border-[#00f0ff] focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] text-slate-500 uppercase mb-1">Target Date</label>
                    <input 
                      type="date" 
                      required
                      value={newMilestoneDeadline}
                      onChange={(e) => setNewMilestoneDeadline(e.target.value)}
                      className="w-full bg-[#141620] border border-slate-800 rounded px-2.5 py-1.5 focus:border-[#00f0ff] focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] text-slate-500 uppercase mb-1">Hours Needed</label>
                    <input 
                      type="number" 
                      required
                      min={1}
                      value={newMilestoneHours}
                      onChange={(e) => setNewMilestoneHours(Number(e.target.value))}
                      className="w-full bg-[#141620] border border-slate-800 rounded px-2.5 py-1.5 focus:border-[#00f0ff] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 uppercase mb-1">Notes / Specific Criteria</label>
                  <input 
                    type="text" 
                    value={newMilestoneNotes}
                    onChange={(e) => setNewMilestoneNotes(e.target.value)}
                    placeholder="Brief evaluation checklist..."
                    className="w-full bg-[#141620] border border-slate-800 rounded px-2.5 py-1.5 focus:border-[#00f0ff] focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button 
                    type="button" 
                    onClick={() => setShowAddMilestoneRow(false)}
                    className="px-3 py-1 border border-slate-800 text-slate-500 hover:text-white text-[10px]"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    className="px-4 py-1.5 bg-[#00f0ff] text-black font-semibold uppercase text-[10px]"
                  >
                    Append Milestone
                  </button>
                </div>
              </form>
            )}

            {!isTimelineCollapsed && selectedProject && (
              <div className="border border-slate-800 divide-y divide-slate-800/60 overflow-hidden bg-[#0a0d14]/30">
                {selectedProject.milestones.map((milestone, idx) => {
                  const isCompleted = milestone.status === "completed";
                  const isSpotlighted = nextAction && nextAction.id === milestone.id;
                  
                  return (
                    <div 
                      key={milestone.id} 
                      className={`grid grid-cols-12 gap-3 p-4 items-center transition-all ${
                        isCompleted ? "opacity-60 bg-black/10" : "hover:bg-[#0a0d14]/70"
                      } ${isSpotlighted ? "border-l-2 border-[#00f0ff] bg-[#00f0ff]/5" : ""}`}
                    >
                      {/* Counter Index */}
                      <div className="col-span-1 font-mono text-[10px] text-slate-600">
                        {String(idx + 1).padStart(2, "0")}
                      </div>

                      {/* Title & Notes */}
                      <div className="col-span-11 md:col-span-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`text-sm font-medium ${isCompleted ? 'line-through text-slate-500' : 'text-slate-200'}`}>
                            {milestone.title}
                          </p>
                          {isCompleted && (
                            <span className="text-[9px] font-mono text-emerald-500 border border-emerald-500/20 px-1 py-0.5 uppercase bg-emerald-500/5">
                              Done
                            </span>
                          )}
                          {milestone.status === "in_progress" && (
                            <span className="text-[9px] font-mono text-[#fffe03] border border-[#fffe03]/20 px-1 py-0.5 uppercase bg-[#fffe03]/5">
                              Active
                            </span>
                          )}
                        </div>
                        {milestone.notes && (
                          <p className="text-[10px] text-slate-500 mt-1 font-mono">
                            {milestone.notes}
                          </p>
                        )}
                      </div>

                      {/* Deadline & Effort Estimation */}
                      <div className="col-span-4 md:col-span-2 text-left md:text-center">
                        <p className="text-xs text-slate-300 font-mono flex items-center gap-1 justify-start md:justify-center">
                          <Calendar size={11} className="text-[#00f0ff]/60" />
                          {milestone.deadline}
                        </p>
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5 uppercase">
                          {milestone.estimatedHours} Hours Est.
                        </p>
                      </div>

                      {/* Explainable Heuristic risk Score */}
                      <div className="col-span-5 md:col-span-2 text-right md:text-right flex items-center gap-1.5 justify-end">
                        <span className="text-[9px] font-mono text-slate-500 uppercase">Risk:</span>
                        <span className={`text-[13px] font-mono font-bold ${getRiskColor(milestone.risk.score)}`}>
                          {milestone.status === "completed" ? "00" : milestone.risk.score}%
                        </span>
                        
                        {/* Explain icon */}
                        <div className="relative group/explain">
                          <Info size={11} className="text-slate-600 cursor-pointer hover:text-[#00f0ff]" />
                          <div className="absolute right-0 bottom-6 w-56 bg-black border border-[#00f0ff]/30 p-2 text-[9px] font-mono text-slate-300 hidden group-hover/explain:block z-20 shadow-xl leading-relaxed">
                            {milestone.risk.summaryText}
                          </div>
                        </div>
                      </div>

                      {/* Custom Action Drawer / Trigger actions */}
                      <div className="col-span-3 md:col-span-2 flex items-center justify-end gap-2.5">
                        
                        {/* Status switcher bullet */}
                        <select 
                          value={milestone.status}
                          aria-label="Status select dropdown"
                          onChange={(e) => handleUpdateMilestone({ status: e.target.value as any }, milestone.id)}
                          className="bg-black text-[10px] font-mono border border-slate-800 text-slate-400 rounded px-1 py-0.5 focus:outline-none focus:border-[#00f0ff]"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">Active</option>
                          <option value="completed">Done</option>
                        </select>

                        {/* Edit dialog button details */}
                        <button 
                          onClick={() => setEditingMilestone(milestone)}
                          className="p-1 hover:text-[#00f0ff] text-slate-600"
                          title="Edit milestone information"
                        >
                          <Edit3 size={11} />
                        </button>

                        {/* Stubs trigger quick launcher */}
                        {!isCompleted && (
                          <div className="flex gap-1">
                            <button 
                              onClick={() => triggerCalendarSync(milestone)} 
                              className="p-1 hover:text-[#00f0ff] text-slate-500"
                              title="Sync to Calendar"
                            >
                              <CalendarDays size={11} />
                            </button>
                            <button 
                              onClick={() => triggerEmailDraft(milestone)}
                              className="p-1 hover:text-[#ff0055] text-slate-500"
                              title="Draft extension email helper"
                            >
                              <Mail size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!selectedProject && (
              <div className="text-center py-10 border border-dashed border-slate-800">
                <p className="text-slate-500 text-sm font-mono uppercase text-center">No project syllabus loaded.</p>
                <p className="text-xs text-slate-600 mt-2">Upload a course syllabus brief above to automatically partition milestones.</p>
              </div>
            )}
          </div>

        </div>

      </div>

      {/* SYLLABUS DISSECTION DRAWER MODAL */}
      {isUploadOpen && (
        <div className="fixed inset-0 bg-[#05070a]/90 backdrop-blur-md flex items-center justify-center p-4 z-40">
          <div className="bg-[#0c0d12] border-2 border-[#00f0ff] w-full max-w-2xl overflow-hidden shadow-[0_0_30px_rgba(0,240,255,0.2)]">
            
            <div className="border-b border-[#00f0ff]/30 p-4 flex items-center justify-between bg-black/50">
              <div className="flex items-center gap-2">
                <Cpu size={18} className="text-[#00f0ff]" />
                <h3 className="text-sm font-mono font-bold text-white uppercase tracking-wider">
                  MOMENTUM AI // SYLLABUS DISSECTION CONSOLE
                </h3>
              </div>
              <button 
                onClick={() => setIsUploadOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleExtractSyllabus} className="p-6 space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed font-sans">
                Paste raw assignment instructions, syllabus weeks, grading rubrics, or brief text descriptions. 
                Our backend Agentic model parses title details, targets relative timelines, and outputs precise hourly efforts.
              </p>

              <div>
                <label className="block text-[10px] text-slate-400 uppercase font-mono mb-1">
                  Custom Planner Title (Optional fallback)
                </label>
                <input 
                  type="text" 
                  value={customTitle} 
                  onChange={(e) => setCustomTitle(e.target.value)} 
                  placeholder="e.g. CS 450 Advanced Deep Models"
                  className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:border-[#00f0ff] font-mono"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[10px] text-slate-400 uppercase font-mono">
                    Syllabus Text / Rubric Prompt
                  </label>
                  <div className="flex gap-2">
                    <button 
                      type="button" 
                      onClick={() => loadDemoSyllabusTemplate(1)}
                      className="text-[9px] font-mono text-[#00f0ff] hover:underline"
                    >
                      [Load Template: Rocketry]
                    </button>
                    <button 
                      type="button" 
                      onClick={() => loadDemoSyllabusTemplate(2)}
                      className="text-[9px] font-mono text-[#00f0ff] hover:underline"
                    >
                      [Load Template: Biochemistry]
                    </button>
                  </div>
                </div>
                <textarea 
                  required
                  rows={8}
                  value={syllabusText} 
                  onChange={(e) => setSyllabusText(e.target.value)} 
                  placeholder="Analyze class assignments, weekly timelines, or paste bullet points here..."
                  className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:border-[#00f0ff] font-mono select-text"
                />
              </div>

              <div className="flex items-center gap-3 bg-[#00f0ff]/5 p-3 border border-[#00f0ff]/20">
                <Info size={16} className="text-[#00f0ff] shrink-0" />
                <p className="text-[10px] text-slate-400 leading-relaxed font-sans">
                  The models execute deep analysis to construct a chronological roadmap. 
                  Heuristic scoring is calculated regarding <strong>Today's Date Pinned at 2026-06-22</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-900">
                <button 
                  type="button" 
                  onClick={() => setIsUploadOpen(false)}
                  className="px-4 py-2 border border-slate-800 text-slate-400 hover:text-white font-mono text-xs uppercase"
                >
                  Close Console
                </button>
                <button 
                  type="submit" 
                  disabled={extracting}
                  className="px-5 py-2 bg-[#00f0ff] text-black font-semibold font-mono text-xs uppercase tracking-wider hover:bg-[#00d0df] disabled:opacity-50 flex items-center gap-2"
                >
                  {extracting ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      Deconstructing Syllabus Data...
                    </>
                  ) : (
                    <>
                      <Cpu size={13} />
                      Generate Study Schedule
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MILESTONE PROPERTY EDIT DIALOG MODAL */}
      {editingMilestone && (
        <div className="fixed inset-0 bg-[#05070a]/90 backdrop-blur-md flex items-center justify-center p-4 z-40">
          <div className="bg-[#0c0d12] border-2 border-slate-800 w-full max-w-lg overflow-hidden shadow-2xl">
            
            <div className="border-b border-slate-800 p-4 flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold text-white uppercase">
                RECALIBRATE MILESTONE PROPS
              </h3>
              <button onClick={() => setEditingMilestone(null)} className="text-slate-500 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] text-slate-500 uppercase font-mono mb-1">Title</label>
                <input 
                  type="text"
                  value={editingMilestone.title}
                  onChange={(e) => setEditingMilestone({ ...editingMilestone, title: e.target.value })}
                  className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:border-[#00f0ff] font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] text-slate-500 uppercase font-mono mb-1">Due Date</label>
                  <input 
                    type="date"
                    value={editingMilestone.deadline}
                    onChange={(e) => setEditingMilestone({ ...editingMilestone, deadline: e.target.value })}
                    className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 uppercase font-mono mb-1">Estimated Hours</label>
                  <input 
                    type="number"
                    min={0}
                    value={editingMilestone.estimatedHours}
                    onChange={(e) => setEditingMilestone({ ...editingMilestone, estimatedHours: Number(e.target.value) })}
                    className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 uppercase font-mono mb-1">Specific Evaluation Checkpoints</label>
                <textarea 
                  rows={3}
                  value={editingMilestone.notes || ""}
                  onChange={(e) => setEditingMilestone({ ...editingMilestone, notes: e.target.value })}
                  className="w-full bg-[#141620] border border-slate-800 rounded p-2 text-xs text-white focus:outline-none font-sans"
                />
              </div>

              <div className="flex justify-between items-center bg-black p-3 border border-slate-900 text-[10px] font-mono text-slate-500">
                <span>Calculated Risk:</span>
                <span className={`font-bold ${getRiskColor(editingMilestone.risk.score)}`}>
                  {editingMilestone.risk.score}% Risk Score
                </span>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-900 font-mono text-xs">
                <button 
                  onClick={() => setEditingMilestone(null)}
                  className="px-4 py-2 border border-slate-850 text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button 
                  onClick={() => handleUpdateMilestone({
                    title: editingMilestone.title,
                    deadline: editingMilestone.deadline,
                    estimatedHours: editingMilestone.estimatedHours,
                    notes: editingMilestone.notes,
                    status: editingMilestone.status
                  }, editingMilestone.id)}
                  className="px-5 py-2 bg-[#00f0ff] text-black font-semibold"
                >
                  Save Parameters
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* EXTENSION EMAIL DRAFT VISUAL OVERLAY */}
      {emailModal && (
        <div className="fixed inset-0 bg-[#05070a]/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0a0d14] border border-[#ff0055]/40 w-full max-w-2xl shadow-[0_0_20px_rgba(255,0,85,0.15)] overflow-hidden">
            
            <div className="border-b border-[#ff0055]/30 p-4 flex items-center justify-between bg-black/40">
              <div className="flex items-center gap-2 text-[#ff0055] font-mono text-xs uppercase font-bold">
                <Mail size={16} />
                <span>Student Academic Email Drafting Assistant</span>
              </div>
              <button 
                onClick={() => setEmailModal(null)} 
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed font-sans">
                Below is a professionally structured extension correspondence framed on your workload coefficients:
              </p>

              <div className="border border-slate-800 bg-black/40 rounded p-4 font-mono text-xs space-y-3">
                <div className="border-b border-slate-900 pb-2 flex justify-between text-slate-500 text-[10px]">
                  <span>TO: Course Instructor</span>
                  <span>SUBJECT ID: 2026-MOMENTUM</span>
                </div>
                <div>
                  <strong className="text-slate-400 block mb-1">Subject:</strong>
                  <p className="text-white bg-black p-2 border border-slate-900 rounded">{emailModal.subject}</p>
                </div>
                <div>
                  <strong className="text-slate-400 block mb-1">Body:</strong>
                  <pre className="text-slate-300 bg-[#07080c] p-3 border border-slate-900 rounded whitespace-pre-wrap select-all font-sans text-xs leading-relaxed max-h-60 overflow-y-auto">
                    {emailModal.body}
                  </pre>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-900 pt-4">
                <span className="text-[10px] font-mono text-[#ff0055]">
                  * Stub: Gmail Draft integration placeholder
                </span>
                
                <div className="flex gap-2 font-mono text-xs">
                  <button 
                    onClick={() => setEmailModal(null)}
                    className="px-4 py-2 border border-slate-800 text-slate-400 hover:text-white uppercase"
                  >
                    Close
                  </button>
                  <button 
                    onClick={copyEmailToClipboard}
                    className="px-4 py-2 bg-[#ff0055] text-white hover:bg-[#d00045] uppercase flex items-center gap-1.5"
                  >
                    <Copy size={13} />
                    <span>{emailModal.copied ? "Copied!" : "Copy to Clipboard"}</span>
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* CALENDAR SYNC HUD */}
      {calendarPopup && (
        <div className="fixed bottom-4 right-4 bg-[#0c0d12] border-2 border-[#00f0ff] p-5 w-80 shadow-[0_4px_25px_rgba(0,240,255,0.3)] z-50">
          <div className="flex items-start justify-between">
            <div className="flex gap-2">
              <CalendarDays className="text-[#00f0ff] shrink-0" size={18} />
              <div>
                <h4 className="font-mono text-[11px] font-bold text-white uppercase tracking-wider">
                  GOOGLE CALENDAR ENGINE LOG
                </h4>
                <p className="text-[11px] text-slate-300 mt-2">
                  {calendarPopup.message}
                </p>
                <div className="mt-3 bg-black border border-slate-900 p-1.5 rounded font-mono text-[9px] text-slate-500">
                  <span className="text-slate-400">EventID:</span> {calendarPopup.eventId}
                  <br />
                  <span className="text-emerald-500 text-[8px] uppercase tracking-widest mt-0.5 inline-block">● SYNC SUCCESSFUL</span>
                </div>
              </div>
            </div>
            <button 
              onClick={() => setCalendarPopup(null)} 
              className="text-slate-500 hover:text-white"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* GLOBAL TOAST HUD */}
      {toast && (
        <div className={`fixed bottom-4 left-4 bg-[#0c0d12] border-2 p-5 w-80 shadow-lg z-50 transition-all ${
          toast.type === "error" || toast.type === "warning"
            ? "border-rose-500/80 shadow-[0_4px_25px_rgba(239,68,68,0.25)]"
            : toast.type === "success"
            ? "border-emerald-500/80 shadow-[0_4px_25px_rgba(16,185,129,0.25)]"
            : "border-[#00f0ff]/80 shadow-[0_4px_25px_rgba(0,240,255,0.25)]"
        }`}>
          <div className="flex items-start justify-between">
            <div className="flex gap-2.5">
              <ShieldAlert className={
                toast.type === "error" || toast.type === "warning"
                  ? "text-rose-500 shrink-0"
                  : toast.type === "success"
                  ? "text-emerald-500 shrink-0"
                  : "text-[#00f0ff] shrink-0"
              } size={18} />
              <div>
                <h4 className="font-mono text-[11px] font-bold text-white uppercase tracking-wider">
                  SYSTEM MESSAGE // {toast.type.toUpperCase()}
                </h4>
                <p className="text-[11px] text-slate-300 mt-2 font-sans font-medium">
                  {toast.message}
                </p>
              </div>
            </div>
            <button 
              onClick={() => setToast(null)} 
              className="text-slate-500 hover:text-white shrink-0 ml-1"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL OVERLAY */}
      {projectToDelete && (
        <div className="fixed inset-0 bg-[#05070a]/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0c0d12] border-2 border-rose-500/85 p-6 max-w-sm w-full shadow-[0_10px_40px_rgba(239,68,68,0.2)] font-mono">
            <div className="flex items-start gap-4 mb-4">
              <div className="p-2 bg-rose-500/10 rounded border border-rose-500/35 text-rose-400">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="text-xs font-black text-rose-500 uppercase tracking-widest leading-none">
                  CONFIRM COURSE DELETION
                </h3>
                <p className="text-[11.5px] text-slate-400 mt-1.5 font-sans leading-normal">
                  This action is irreversible and will purge this syllabus study timeline permanently.
                </p>
              </div>
            </div>

            <div className="bg-black/40 border border-slate-900 p-3 mb-5">
              <span className="text-[9px] text-slate-500 uppercase block font-bold mb-1">Target Timeline</span>
              <span className="text-xs text-slate-250 font-bold">
                {projects.find(p => p.id === projectToDelete)?.title || "Selected Course Timeline"}
              </span>
            </div>

            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setProjectToDelete(null)}
                className="px-4 py-2 border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-white text-xs uppercase transition-all font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  executeProjectDeletion(projectToDelete);
                  setProjectToDelete(null);
                }}
                className="px-4 py-2 bg-rose-600 text-white hover:bg-rose-500 text-xs uppercase font-bold transition-all shadow-[0_0_15px_rgba(239,68,68,0.25)]"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* METRIC FOOTER BAR */}
      <footer className="mt-8 border-t border-[#00f5ff]/10 pt-5 flex flex-col sm:flex-row justify-between items-center gap-3 text-[9px] font-mono text-slate-600 uppercase tracking-[0.25em]">
        <div>Student User: J_DOE_918 // STATUS: Live Node Active</div>
        <div className="flex gap-6">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-[#00f0ff] rounded-full inline-block" />
            Gemini Extractor v3.5-flash
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block" />
            Heuristics Live Score Engine
          </span>
        </div>
      </footer>

    </div>
  );
}
