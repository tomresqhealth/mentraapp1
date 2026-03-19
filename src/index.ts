import { AppServer, AppSession, TranscriptionData, ButtonPress } from '@mentra/sdk';
import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from 'dotenv';

dotenv.config();

// Initialize Gemini 3.1 Pro 
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const model = genAI.getGenerativeModel({
  model: "gemini-3.1-pro-preview",
  systemInstruction: 
    "You are a helpful assistant for a user wearing Mentra Live smart glasses. " +
    "You have no screen; your responses MUST be concise and optimized for spoken audio. " +
    "Always use Google Search for factual queries. Prioritize deep reasoning.",
});

class TomGeminiApp extends AppServer {
  private activeChats = new Map<string, any>();

  protected async onSession(session: AppSession, sessionId: string, userId: string) {
    session.logger.info(`Session started for Tom: ${userId}`);
    await session.audio.speak("Gemini 3.1 Pro is online. Thinking and Search are active.");

    const chat = model.startChat({
      generationConfig: {
        thinkingLevel: "HIGH", // This enables the 'Deep Thinking' you wanted
        temperature: 1.0,
      },
      tools: [{ googleSearch: {} }], // This enables live web grounding
    });
    this.activeChats.set(sessionId, chat);

    // Listen for your voice prompts
    session.events.onTranscription(async (data: TranscriptionData) => {
      if (!data.isFinal) return;
      await this.processQuery(session, sessionId, data.text);
    });

    // Listen for the main button press to take a photo
    session.events.onButtonPress(async (data: ButtonPress) => {
      if (data.buttonId === 'main' && data.pressType === 'short') {
        await session.audio.speak("Analyzing view...");
        const photo = await session.camera.requestPhoto({ size: "large" });
        await this.processQuery(session, sessionId, "What am I looking at?", photo.buffer);
      }
    });
  }

  private async processQuery(session: AppSession, sessionId: string, text: string, imageBuffer?: Buffer) {
    const chat = this.activeChats.get(sessionId);
    if (!chat) return;

    try {
      const parts: any[] = [{ text }];
      if (imageBuffer) {
        parts.push({
          inlineData: { mimeType: "image/jpeg", data: imageBuffer.toString('base64') }
        });
      }

      const result = await chat.sendMessage(parts);
      await session.audio.speak(result.response.text());
    } catch (error) {
      session.logger.error("Gemini Error:", error);
      await session.audio.speak("I hit a snag while thinking. Try again.");
    }
  }

  protected async onStop(sessionId: string) {
    this.activeChats.delete(sessionId);
  }
}

const server = new TomGeminiApp({
  packageName: process.env.PACKAGE_NAME!,
  apiKey: process.env.MENTRAOS_API_KEY!,
  port: parseInt(process.env.PORT || '3000'),
});

server.start();