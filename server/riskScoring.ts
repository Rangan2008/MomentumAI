/**
 * MOMENTUM AI - Risk Scoring Mechanism
 * A transparent, explainable heuristic-based calculation of risk for academic milestones.
 */

import { Milestone } from "./schema";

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

/**
 * Calculates a transparent Risk Score (0-100) using a simple, explainable heuristic.
 * 
 * Heuristic Rules:
 * - If Milestone is completed -> 0 Risk.
 * - Workload Density (0 to 60 pts): Number of hours required divided by days left. If > 4 hrs/day, heavy risk.
 * - Deadline Overdue (0 to 100 pts): If days remaining is negative or 0 (and task not done).
 * - Context/Overlaps (0 to 20 pts): Count pending/in-progress tasks due +/- 3 days of this task's deadline.
 * - Complexity/Sub-tasks (0 to 20 pts): Number of bullet points (checkpoints) in notes, or title complexity.
 * - Output includes a detailed transparent component breakdown.
 */
export function calculateMilestoneRisk(
  task: Milestone,
  allTasks: Milestone[],
  evaluationDateStr?: string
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
  
  // Parse evaluation date (defaulting to system's current time or specified time)
  const today = evaluationDateStr ? new Date(evaluationDateStr) : new Date();
  today.setHours(0, 0, 0, 0);

  const deadline = new Date(task.deadline);
  deadline.setHours(0, 0, 0, 0);

  // Calculate days remaining (inclusive of today)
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
    // Standard workload density: estHours / daysRemaining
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

  // Same-window overlaps check (+/- 3 days)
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
    // 6 points per overlapping pending task, capped at 20 points
    overlapScore = Math.min(overlapCount * 6, 20);
    reasons.push(
      `Shared window conflicts: ${overlapCount} other task(s) are due +/- ${windowDays} days. (+${overlapScore} pts)`
    );
  }

  // Complexity & Sub-task Factor
  // Parse sub-tasks from notes by splitting lines and searching for bullets (-, *, •, 1., etc.)
  let subTaskCount = 0;
  if (task.notes) {
    const lines = task.notes.split(/\n+/);
    lines.forEach(line => {
      const trimmed = line.trim();
      // Test if starts with typical bullet structures
      if (/^[-*•+]/i.test(trimmed) || /^\d+[.)]/i.test(trimmed) || trimmed.length > 25) {
        subTaskCount++;
      }
    });
  }

  // Calculate complexity points based on subTaskCount and keywords
  let compPoints = Math.min(subTaskCount * 3, 12); // up to 12 pts from checklists
  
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

  // Final summed score caps at 100
  let rawSum = overdueScore + workloadScore + overlapScore + complexityScore;
  const finalScore = Math.min(Math.max(Math.round(rawSum), 0), 100);

  // Generate a concise explainable single-line summary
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
