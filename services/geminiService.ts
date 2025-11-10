import { GoogleGenAI, Type } from "@google/genai";
import { CleanSuggestion, DayData, WorkerEntry } from '../types';

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  console.warn("API_KEY environment variable is not set. Gemini features will be disabled.");
}

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const model = 'gemini-2.5-flash';

// Helper to format currency
const nf = new Intl.NumberFormat('en-US');
const money = (v: number) => {
    const n = +v || 0;
    const s = n < 0 ? '-' : '';
    return s + nf.format(Math.abs(n)) + ' YER';
};

export const geminiService = {
  isConfigured: () => !!ai,

  getSmartEntries: async (text: string): Promise<Partial<WorkerEntry>[]> => {
    if (!ai) throw new Error("Gemini API is not configured.");

    const schema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          "name": { type: Type.STRING, description: "Worker's name" },
          "hours": { type: Type.NUMBER, description: "Number of hours worked" },
          "received": { type: Type.NUMBER, description: "Amount received as advance/payment" },
          "note": { type: Type.STRING, description: "Any additional note" }
        },
        required: ["name", "hours"]
      }
    };

    const userQuery = `You are an accounting app assistant. Analyze the following text and convert it into a JSON array based on the provided schema. 'received' is for advances or payments. 'note' is for any extra details. If 'received' or 'note' are not mentioned, use 0 and an empty string respectively.
Text to analyze:
"${text}"`;

    const response = await ai.models.generateContent({
        model,
        contents: userQuery,
        config: {
            responseMimeType: "application/json",
            responseSchema: schema,
        }
    });

    const jsonText = response.text.trim();
    return JSON.parse(jsonText);
  },

  generateWorkerMessage: async (name: string, dueAmount: number): Promise<string> => {
    if (!ai) throw new Error("Gemini API is not configured.");

    const dueMoney = money(Math.abs(dueAmount));
    const isDuePositive = dueAmount > 0;
    const statusText = isDuePositive ? 'متبقي له (دين عليك)' : (dueAmount < 0 ? 'متبقي عليه (سلفة)' : 'تمت تصفية حسابه.');

    const systemPrompt = "You are a professional and polite assistant creating WhatsApp / SMS messages in Arabic. Your task is to write a brief, friendly message (no more than 3 sentences) to a worker about their current balance. The message should be direct and accurately state the amount and status (owed to them or by them).";

    const userQuery = `Please draft a message to the worker "${name}" regarding their account.
Status: ${statusText}
Amount: ${dueMoney}`;

    const response = await ai.models.generateContent({
        model,
        contents: userQuery,
        config: {
            systemInstruction: systemPrompt
        }
    });
    
    return response.text.trim();
  },

  generateDaySummary: async (date: string, dayData: DayData | undefined, totals: any): Promise<string> => {
    if (!ai) throw new Error("Gemini API is not configured.");
    if (!dayData || !dayData.rows || dayData.rows.length === 0) {
        return 'لا توجد بيانات عمال مسجلة لهذا اليوم لتلخيصها.';
    }

    const calcWage = (hours: number, rate: number) => +((hours || 0) * (rate || 0)).toFixed(2);
    const calcDue = (wage: number, received: number) => +((wage || 0) - (received || 0)).toFixed(2);
    const dec = (v: number, d = 2) => (Number(v || 0)).toFixed(d);

    const summaries = dayData.rows.map(row => {
        const wage = calcWage(row.hours, dayData.rate);
        const due = calcDue(wage, row.received);
        const dueAbs = Math.abs(due);
        const status = due > 0 ? `متبقي له (${nf.format(dueAbs)})` : (due < 0 ? `متبقي عليه سلفة (${nf.format(dueAbs)})` : 'تمت تصفية حسابه.');
        
        return `العامل: ${row.name || 'غير مسمى'}، الساعات: ${dec(row.hours)}، الأجر: ${nf.format(wage)}، المستلم: ${nf.format(row.received)}، الوضع النهائي: ${status}. الملاحظة: ${row.note || 'لا توجد'}`;
    });

    const systemPrompt = "You are a professional accounting assistant. Your task is to write an executive summary (no more than 5 sentences) for the daily worker data provided. You should focus on the main totals (hours, wages, and final balance) and any important notes.";
    
    const userQuery = `Summarize the day ${date} based on this data:
1. Totals:
   - Total Hours: ${totals.tHours}
   - Total Wages: ${totals.tWages}
   - Total Received: ${totals.tReceived}
   - Total Due (Final Balance): ${totals.tDue}
2. Worker Details (for context and notes):
${summaries.join('\n')}`;

    const response = await ai.models.generateContent({
        model,
        contents: userQuery,
        config: {
            systemInstruction: systemPrompt
        }
    });

    return response.text.trim();
  },
  
  getCleanNameSuggestions: async (names: string[]): Promise<CleanSuggestion[]> => {
    if (!ai) throw new Error("Gemini API is not configured.");

    const schema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          "primary_name": { "type": Type.STRING, "description": "The correct, standardized name to keep." },
          "duplicates": { 
            "type": Type.ARRAY, 
            // FIX: Removed stray quote after Type.STRING which caused a syntax error.
            "items": { "type": Type.STRING }, 
            "description": "List of names that should be merged into primary_name." 
          }
        },
        required: ["primary_name", "duplicates"]
      }
    };

    const userQuery = `You are a professional name editor. You have a list of worker names. Identify names that are orthographically similar, duplicates, or contain minor errors (e.g., 'أحمد' and 'احمد' or 'علي' and 'على').
    Output ONLY a JSON array with merge suggestions. For each suggestion, specify the primary name to keep, and a list of other names that should be replaced by this primary name.
    List of names: [${names.join(', ')}]`;

    const response = await ai.models.generateContent({
        model,
        contents: userQuery,
        config: {
            responseMimeType: "application/json",
            responseSchema: schema
        }
    });

    const jsonText = response.text.trim();
    return JSON.parse(jsonText || '[]');
  }
};
