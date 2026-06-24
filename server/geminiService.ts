/**
 * MOMENTUM AI - Gemini API extraction service
 * Utilizes the official @google/genai SDK to parse project details from syllabus text.
 */

import { GoogleGenAI, Type } from "@google/genai";

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      console.warn("[MOMENTUM AI] GEMINI_API_KEY environment variable is not defined - Using rich local fallback models.");
      throw new Error("GEMINI_API_KEY is missing. Please add it in your Secrets / Env configuration.");
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

export interface ExtractedMilestone {
  title: string;
  deadline: string; // YYYY-MM-DD
  estimatedHours: number;
  notes: string;
}

export interface ExtractionResult {
  projectTitle: string;
  finalDeadline: string; // YYYY-MM-DD
  milestones: ExtractedMilestone[];
  notes?: string;
}

/**
 * Uses Gemini 3.5 Flash with responseSchema to parse a project brief/syllabus and return
 * modular milestones.
 */
export async function extractProjectMilestones(
  sourceText: string,
  referenceDateStr?: string
): Promise<ExtractionResult> {
  const referenceDate = referenceDateStr ? new Date(referenceDateStr) : new Date();
  const dateContext = `Today's date is: ${referenceDate.toISOString().split("T")[0]} (${referenceDate.toLocaleDateString("en-US", { weekday: 'long' })}). 
  Use this to translate relative dates (e.g. 'next Friday', 'due in 3 weeks', 'Oct 15') into absolute YYYY-MM-DD deadlines. 
  Ensure deadlines are set in the future relative to this current date, likely in 2026 or appropriate school terms.`;

  try {
    const client = getGeminiClient();

    const prompt = `
      You are an expert academic project advisor. Analyze the following project brief, syllabus, or course assignment details and extract the critical milestones.
      
      Extraction Guidelines:
      1. Extract the main Project Title / Course Name.
      2. Identify the final Project completion Deadline.
      3. Deconstruct the project into 3 to 5 logical, actionable, chronological major milestones (e.g. Research, Draft Outline, Core Programming, Final Review/Polishing).
      4. For each milestone:
         - Create a clear, active title.
         - Extrapolate or calculate the exact YYYY-MM-DD deadline based on the text context and the reference date below.
         - Estimate the reasonable time effort in HOURS required to complete this milestone (e.g., 5, 12, 20 hours).
         - Include a short notes instruction or criteria.

      Context:
      ${dateContext}

      Syllabus / Source Text To Analyze:
      ---
      ${sourceText}
      ---
    `;

    const response = await client.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are a professional student academic success agent. You extract highly clear, actionable milestones with estimated hours and absolute dates from raw text inputs. Always output strict JSON fitting the specified schema.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["projectTitle", "finalDeadline", "milestones"],
          properties: {
            projectTitle: {
              type: Type.STRING,
              description: "The name of the project or course code / title.",
            },
            finalDeadline: {
              type: Type.STRING,
              description: "Final deadline YYYY-MM-DD format.",
            },
            milestones: {
              type: Type.ARRAY,
              description: "Exactly 3-5 chronological target milestones leading up to the final project deadline.",
              items: {
                type: Type.OBJECT,
                required: ["title", "deadline", "estimatedHours", "notes"],
                properties: {
                  title: {
                    type: Type.STRING,
                    description: "Short descriptive name of the milestone (e.g. 'Literature Search & Bibliography')",
                  },
                  deadline: {
                    type: Type.STRING,
                    description: "Strictly YYYY-MM-DD formatted deadline string.",
                  },
                  estimatedHours: {
                    type: Type.INTEGER,
                    description: "Estimated hours of focused work required for this block (e.g. 10).",
                  },
                  notes: {
                    type: Type.STRING,
                    description: "Brief academic checklist or actionable key criteria for this milestone.",
                  },
                },
              },
            },
            notes: {
              type: Type.STRING,
              description: "Supplementary feedback, motivation, or brief study advice.",
            },
          },
        },
      },
    });

    const parsedResult = JSON.parse(response.text?.trim() || "{}");
    return parsedResult as ExtractionResult;

  } catch (error: any) {
    console.error("[MOMENTUM AI] Gemini API extraction failed:", error);
    
    // Return a useful default fallback with dates relative to 2026-06-22
    // this acts as a robust recovery so the app never crashes
    return getLocalAcademicFallback(sourceText, referenceDate);
  }
}

/**
 * Creates a smart mock extraction from the provided input text, targeting academic deadlines
 * relative to the date, which ensures off-line utility works seamlessly.
 */
function getLocalAcademicFallback(text: string, referenceDate: Date): ExtractionResult {
  const defaultYear = referenceDate.getFullYear();
  const defaultMonth = referenceDate.getMonth();
  const defaultDay = referenceDate.getDate();

  // Pick or extract a title from text
  let detectedTitle = "Momentum AI Course Project";
  const titleMatch = text.match(/(syllabus|project|class|course|homework|assignment|paper|thesis):\s*([^\n\r.]+)/i);
  if (titleMatch && titleMatch[2]) {
    detectedTitle = titleMatch[2].trim() + " Planner";
  } else if (text.trim().length > 0) {
    detectedTitle = text.split("\n")[0].substring(0, 45).trim() + "... Planner";
  }

  // Generate 4 staggered milestones 
  const milestone1Date = new Date(referenceDate);
  milestone1Date.setDate(defaultDay + 4);
  const milestone2Date = new Date(referenceDate);
  milestone2Date.setDate(defaultDay + 11);
  const milestone3Date = new Date(referenceDate);
  milestone3Date.setDate(defaultDay + 18);
  const milestone4Date = new Date(referenceDate);
  milestone4Date.setDate(defaultDay + 25);

  const format = (d: Date) => d.toISOString().split("T")[0];

  return {
    projectTitle: detectedTitle,
    finalDeadline: format(milestone4Date),
    milestones: [
      {
        title: "Phase 1: Research, Source Mapping & Bibliography",
        deadline: format(milestone1Date),
        estimatedHours: 8,
        notes: "Scan reading assignments, find 3-4 scholarly papers or secondary references, and prepare outline summaries."
      },
      {
        title: "Phase 2: Draft Framework & Architecture Setup",
        deadline: format(milestone2Date),
        estimatedHours: 15,
        notes: "Build core project outline or code prototype skeleton. Set up key functions and resolve major components."
      },
      {
        title: "Phase 3: Core Implementation & Deep Work Block",
        deadline: format(milestone3Date),
        estimatedHours: 25,
        notes: "Complete majority of content, write main chapters, or implement core algorithms / unit testing."
      },
      {
        title: "Phase 4: Synthesis, Fine-tuning & Final Polishing",
        deadline: format(milestone4Date),
        estimatedHours: 10,
        notes: "Review against rubrics, check bibliography citations, fix any visual styling, and compress file logs."
      }
    ],
    notes: "Note: Extracted offline using local heuristics since GEMINI_API_KEY was not configured or experienced throttling. These milestones are calibrated to balance your workload evenly."
  };
}
