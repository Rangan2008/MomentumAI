/**
 * MOMENTUM AI - Client-side Risk Scoring & Heatmap Generation Mechanisms
 */

export interface RiskResult {
  score: number; // 0 to 100
  reasons: string[];
  summaryText: string;
  breakdown?: {
    workloadScore: number;
    overlapScore: number;
    complexityScore: number;
    overdueScore: number;
  };
}

export interface Milestone {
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

export interface Project {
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

export interface HeatmapTaskBrief {
  id: string;
  title: string;
  projectTitle: string;
  status: string;
  estimatedHours: number;
  riskScore: number;
  summary: string;
}

export interface HeatmapDay {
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

export const REFERENCE_DATE = "2026-06-22";

export function calculateMilestoneRisk(
  task: Partial<Milestone> & { title: string; deadline: string; estimatedHours: number; status: string; notes?: string; id: string },
  allTasks: any[],
  evaluationDateStr: string = REFERENCE_DATE
): RiskResult {
  if (task.status === "completed") {
    return {
      score: 0,
      reasons: ["Milestone is fully completed."],
      summaryText: "0% — Completed successfully!",
      breakdown: { workloadScore: 0, overlapScore: 0, complexityScore: 0, overdueScore: 0 }
    };
  }

  const reasons: string[] = [];
  
  const today = new Date(evaluationDateStr);
  today.setHours(0, 0, 0, 0);

  const deadline = new Date(task.deadline);
  deadline.setHours(0, 0, 0, 0);

  const diffTime = deadline.getTime() - today.getTime();
  const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  let workloadScore = 0;
  let overdueScore = 0;
  let overlapScore = 0;
  let complexityScore = 0;

  if (daysRemaining < 0) {
    overdueScore = 100;
    reasons.push(`Overdue by ${Math.abs(daysRemaining)} day(s)! Requires immediate response (+100 pts).`);
  } else if (daysRemaining === 0) {
    overdueScore = 90;
    reasons.push("Due today! Urgent attention required to complete in-time (+90 pts).");
  } else {
    const hoursPerDay = task.estimatedHours / daysRemaining;
    
    if (hoursPerDay > 4) {
      workloadScore = 55;
      reasons.push(
        `High workload intensity: requires ~${hoursPerDay.toFixed(1)} hours/day (${task.estimatedHours}h total over ${daysRemaining}d left). (+55 pts)`
      );
    } else if (hoursPerDay > 2) {
      workloadScore = 40;
      reasons.push(
        `Moderate-high workload: requires ~${hoursPerDay.toFixed(1)} hours/day (${task.estimatedHours}h total over ${daysRemaining}d left). (+40 pts)`
      );
    } else if (hoursPerDay > 0.5) {
      workloadScore = 20;
      reasons.push(
        `Manageable density: requires ~${hoursPerDay.toFixed(1)} hours/day (${task.estimatedHours}h over ${daysRemaining}d left). (+20 pts)`
      );
    } else {
      workloadScore = 5;
      reasons.push(
        `Low intensity: only ~${hoursPerDay.toFixed(2)} hours/day needed. (+5 pts)`
      );
    }
  }

  const windowDays = 3;
  const targetTime = deadline.getTime();
  const windowMs = windowDays * 24 * 60 * 60 * 1000;

  const overlappingTasks = allTasks.filter(item => {
    if (item.id === task.id || item.status === "completed") return false;
    const itemDate = new Date(item.deadline);
    itemDate.setHours(0, 0, 0, 0);
    const itemTime = itemDate.getTime();
    return Math.abs(itemTime - targetTime) <= windowMs;
  });

  const overlapCount = overlappingTasks.length;
  if (overlapCount > 0) {
    overlapScore = Math.min(overlapCount * 6, 20);
    reasons.push(
      `Shared window conflicts: ${overlapCount} other task(s) are due +/- ${windowDays} days. (+${overlapScore} pts)`
    );
  }

  let subTaskCount = 0;
  if (task.notes) {
    const lines = task.notes.split(/\n+/);
    lines.forEach(line => {
      const trimmed = line.trim();
      if (/^[-*•+]/i.test(trimmed) || /^\d+[.)]/i.test(trimmed) || trimmed.length > 25) {
        subTaskCount++;
      }
    });
  }

  let compPoints = Math.min(subTaskCount * 3, 12);
  
  const lowers = (task.title + " " + (task.notes || "")).toLowerCase();
  const complexityKeywords = ["comprehensive", "difficult", "setup", "architecture", "research", "compile", "testing", "integration", "deploy"];
  let matchedKeyword = false;
  for (const keyword of complexityKeywords) {
    if (lowers.includes(keyword)) {
      compPoints += 4;
      matchedKeyword = true;
      break; 
    }
  }

  complexityScore = Math.min(compPoints, 20);
  if (complexityScore > 0) {
    let desc = `Structural complexity: `;
    if (subTaskCount > 0) desc += `${subTaskCount} sub-task(s) found in criteria`;
    if (matchedKeyword) desc += `${subTaskCount > 0 ? ' & ' : ''}heavy architectural workload identifiers detected`;
    desc += `. (+${complexityScore} pts)`;
    reasons.push(desc);
  }

  let rawSum = overdueScore + workloadScore + overlapScore + complexityScore;
  const finalScore = Math.min(Math.max(Math.round(rawSum), 0), 100);

  let summaryText = "";
  if (daysRemaining < 0) {
    summaryText = `${finalScore}% — Overdue by ${Math.abs(daysRemaining)} days! Needed ${task.estimatedHours} hours.`;
  } else if (daysRemaining === 0) {
    summaryText = `${finalScore}% — Due TODAY! ~${task.estimatedHours} hours remaining.`;
  } else {
    const dailyRateText = (task.estimatedHours / daysRemaining).toFixed(1);
    const overlapText = overlapCount > 0 ? `, plus ${overlapCount} other task(s) in same window` : "";
    const complexityText = subTaskCount > 0 ? `, containing ${subTaskCount} subcheckpoints` : "";
    summaryText = `${finalScore}% — ${daysRemaining}d remaining for ~${task.estimatedHours}h effort (~${dailyRateText}h/day)${overlapText}${complexityText}.`;
  }

  return {
    score: finalScore,
    reasons,
    summaryText,
    breakdown: {
      workloadScore,
      overlapScore,
      complexityScore,
      overdueScore
    }
  };
}

export function generateHeatmapClient(userProjects: Project[]): HeatmapDay[] {
  const start = new Date(REFERENCE_DATE);
  const dayData: HeatmapDay[] = [];

  // Assemble user active milestones
  const allMilestones: { milestone: Milestone; risk: any; projectTitle: string }[] = [];
  userProjects.forEach(p => {
    if (p.milestones) {
      p.milestones.forEach((m: any) => {
        if (m.status !== "completed") {
          allMilestones.push({
            milestone: m,
            risk: m.risk,
            projectTitle: p.title
          });
        }
      });
    }
  });

  for (let i = 0; i < 28; i++) {
    const currentDay = new Date(start);
    currentDay.setDate(start.getDate() + i);
    const currentDayStr = currentDay.toISOString().split("T")[0];

    let dailyWorkloadHours = 0;
    let tasksDueCount = 0;
    let maxRiskValue = 0;

    const tasksDueList: HeatmapTaskBrief[] = [];
    const tasksActiveList: HeatmapTaskBrief[] = [];

    allMilestones.forEach(({ milestone: m, risk, projectTitle }) => {
      const dDate = new Date(m.deadline);
      dDate.setHours(0,0,0,0);
      
      const evalDiff = dDate.getTime() - currentDay.getTime();
      const evalDaysRemaining = Math.ceil(evalDiff / (1000 * 60 * 60 * 24));

      const taskBrief: HeatmapTaskBrief = {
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

  return dayData;
}
