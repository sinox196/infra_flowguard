import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import https from "https";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { GoogleGenAI } from "@google/genai";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Initialize Gemini for fallback
  const genAI = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  app.use(express.json());

  // AI Chat Endpoint
  app.post("/api/ai/chat", async (req, res) => {
    const { message, systemPrompt } = req.body;
    const customApiKey = process.env.CUSTOM_AI_API_KEY || "sk-141a15d78b3b4cc9b3838ba7fd56ff63";
    
    // Attempt 1: Custom Technica GPT (as requested)
    try {
      // Allow self-signed certs for internal endpoints if needed
      const agent = new https.Agent({ rejectUnauthorized: false });
      
      const llm = new ChatOpenAI({
        model: "deep-thinking",
        temperature: 0,
        maxTokens: 4096,
        apiKey: customApiKey,
        configuration: {
          baseURL: "https://gpt.technica-engineering.net/api/v1/",
        },
        topP: 0.9,
        frequencyPenalty: 0.2,
        presencePenalty: 0.2,
        modelKwargs: { seed: 12345 },
      });

      const messages = [
        new SystemMessage(systemPrompt || "You are a helpful engineering assistant."),
        new HumanMessage(message || "Write a short summary of Automotive Ethernet.")
      ];

      const response = await llm.invoke(messages);
      return res.json({ content: response.content, provider: "technica-gpt" });
    } catch (error: any) {
      console.warn("Technica GPT connection failed, attempting fallback to Gemini:", error.message);
      
      // Attempt 2: Gemini Fallback (if original fails or is unreachable)
      try {
        const result = await genAI.models.generateContent({
          model: "gemini-3.5-flash",
          contents: [
            { role: "user", parts: [{ text: `${systemPrompt || "You are a helpful engineering assistant."}\n\nUser Question: ${message || "Write a short summary of Automotive Ethernet."}` }] }
          ],
          config: {
            temperature: 0,
            maxOutputTokens: 4096,
          }
        });
        
        return res.json({ 
          content: result.text, 
          provider: "gemini-fallback",
          warning: "Technica GPT endpoint is currently unreachable. Using Engineering Assistant fallback."
        });
      } catch (geminiError: any) {
        console.error("Gemini Fallback Error:", geminiError);
        return res.status(500).json({ 
          error: "All AI providers failed.", 
          details: error.message,
          geminiDetails: geminiError.message 
        });
      }
    }
  });

  // Jira Proxy Endpoint
  app.post("/api/jira/proxy", async (req, res) => {
    const { email, token, method, path: jiraPath, params, data } = req.body;
    
    // Always use the fixed Jira URL
    const baseUrl = "https://jira.technica-engineering.net";

    if (!token) {
      return res.status(400).json({ error: "Missing Jira Token" });
    }
    
    // Determine auth header
    let authHeader = "";
    if (email) {
      // Standard Basic Auth (username:password or username:PAT)
      authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
    } else {
      // Fallback to Bearer if no username is provided (assume PAT)
      authHeader = `Bearer ${token}`;
    }

    try {
      const response = await axios({
        method: method || "GET",
        url: `${baseUrl}${jiraPath}`,
        headers: {
          Authorization: authHeader,
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Atlassian-Token": "no-check"
        },
        params,
        data,
        timeout: 30000 // 30 second timeout for potentially slow Data Center searches
      });
      res.json(response.data);
    } catch (error: any) {
      console.error("Jira Proxy Error:", {
        message: error.message,
        status: error.response?.status,
        url: `${baseUrl}${jiraPath}`,
        data: error.response?.data
      });

      const status = error.response?.status || 500;
      const errorData = error.response?.data;
      
      // If the error is an HTML page (common on Data Center 401s), send a clean JSON error
      if (typeof errorData === 'string' && (errorData.includes('<!doctype html>') || errorData.includes('<html>'))) {
        return res.status(status).json({ 
          error: "Jira Connection Error", 
          details: `The Jira server returned an error (Status ${status}). This often happens with Data Center when auth fails or a firewall blocks the request.` 
        });
      }
      
      res.status(status).json(errorData || { error: error.message || "Failed to connect to Jira" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
