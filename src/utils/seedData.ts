import { Project, Milestone, calculateMilestoneRisk, REFERENCE_DATE } from "./riskScoring";

export function getSeedProjectsForUserClient(uId: string): Project[] {
  const cleanId = uId.replace(/[^a-zA-Z0-9]/g, "");
  const proj1Id = `proj-cs450-${cleanId}`;
  const proj2Id = `proj-capstone-${cleanId}`;

  const seed1: Milestone[] = [
    {
      id: `ms-1-${cleanId}`,
      projectId: proj1Id,
      userId: uId,
      title: "SRS Documentation & System Figma Wireframes",
      deadline: "2026-06-25",
      estimatedHours: 8,
      status: "completed",
      notes: "Establish software flow charts, define database API routers, and present initial high-fidelity Figma designs to professor.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    },
    {
      id: `ms-2-${cleanId}`,
      projectId: proj1Id,
      userId: uId,
      title: "Express Backend Boilerplate & Auth Middleware Design",
      deadline: "2026-06-28",
      estimatedHours: 10,
      status: "in_progress",
      notes: "Setup JSON Web Token authorization routing, deploy database schemas, and establish verified API endpoints on test environment.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    },
    {
      id: `ms-3-${cleanId}`,
      projectId: proj1Id,
      userId: uId,
      title: "Component Engine & Dynamic Dashboard Views",
      deadline: "2026-07-03",
      estimatedHours: 18,
      status: "pending",
      notes: "Write modular frontend panels, hook up state managers, and verify data flows correctly into risk-calculation widgets.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    },
    {
      id: `ms-4-${cleanId}`,
      projectId: proj1Id,
      userId: uId,
      title: "Full Integration Testing & Final Production Deploy",
      deadline: "2026-07-15",
      estimatedHours: 12,
      status: "pending",
      notes: "Complete comprehensive unit tests, benchmark performance targets, and execute Cloud Run docker deployment.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    }
  ];

  const seed2: Milestone[] = [
    {
      id: `msc-1-${cleanId}`,
      projectId: proj2Id,
      userId: uId,
      title: "Core Thesis Statement & Outline Draft",
      deadline: "2026-06-21",
      estimatedHours: 6,
      status: "pending",
      notes: "Confirm Thesis director, structure 6 modular chapters, and submit proposal outline for review.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    },
    {
      id: `msc-2-${cleanId}`,
      projectId: proj2Id,
      userId: uId,
      title: "Primary Academic Literature Bibliography",
      deadline: "2026-06-29",
      estimatedHours: 15,
      status: "in_progress",
      notes: "Assemble 15 peer-reviewed journals on machine learning optimization techniques and review relevant source methodology.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    },
    {
      id: `msc-3-${cleanId}`,
      projectId: proj2Id,
      userId: uId,
      title: "Chapter 1 & 2 Completed Review",
      deadline: "2026-07-08",
      estimatedHours: 20,
      status: "pending",
      notes: "Draft introduction and literature review sections containing extensive theoretical foundations.",
      createdAt: new Date().toISOString(),
      risk: { score: 0, reasons: [], summaryText: "" }
    }
  ];

  const milestonesWithRisk1 = seed1.map(ms => {
    const risk = calculateMilestoneRisk(ms, seed1, REFERENCE_DATE);
    return { ...ms, risk } as Milestone;
  });

  const active1 = milestonesWithRisk1.filter(m => m.status !== "completed");
  const avgRisk1 = active1.length > 0 ? Math.round(active1.reduce((acc, m) => acc + m.risk.score, 0) / active1.length) : 0;

  const milestonesWithRisk2 = seed2.map(ms => {
    const risk = calculateMilestoneRisk(ms, seed2, REFERENCE_DATE);
    return { ...ms, risk } as Milestone;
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
      createdAt: new Date().toISOString(),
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
      createdAt: new Date().toISOString(),
      milestones: milestonesWithRisk2,
      aggregateRisk: avgRisk2
    }
  ];
}
