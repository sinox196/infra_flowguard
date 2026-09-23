import express from "express";
import path from "path";
import axios from "axios";
import fs from "fs";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import OpenAI from "openai";

// MCP client for Atlassian integration
let mcpClient: Client | null = null;
let toolsCache: any[] | null = null;
let mcpReady: Promise<void> | null = null;

async function connectMCP() {
  if (mcpReady) return mcpReady;
  const transport = new StdioClientTransport({
    command: "uvx",
    args: ["mcp-atlassian"],
    env: {
      JIRA_URL: process.env.JIRA_URL || "https://jira.technica-engineering.net",
      JIRA_PERSONAL_TOKEN: process.env.JIRA_PERSONAL_TOKEN || "",
    },
  });
  mcpClient = new Client(
    { name: "infra-flowguard-ai", version: "1.0.0" },
    { capabilities: {} }
  );
  mcpReady = mcpClient.connect(transport);
  try {
    await mcpReady;
  } catch (err) {
    mcpReady = null;
    mcpClient = null;
    toolsCache = null;
    throw err;
  }
  return mcpReady;
}

async function listMCPTools() {
  if (toolsCache) return toolsCache;
  const result = await mcpClient!.listTools();
  toolsCache = result.tools.map((t: any) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
  return toolsCache;
}

async function callMCPTool(name: string, args: Record<string, unknown>) {
  const result = await mcpClient!.callTool({ name, arguments: args });
  return result;
}

// Connects to MCP Atlassian in the background; safe to call once at process startup.
export function startMcpBackgroundConnect() {
  connectMCP().then(() => {
    console.log("MCP Atlassian connected");
    listMCPTools();
  }).catch((err: any) => {
    console.error("MCP connection failed:", err.message);
  });
}

// Registers every /api/* route on the given Express app. Shared by the monolithic
// server.ts (dev / single-process prod / packaged .exe) and the standalone
// backend-server.ts used when frontend and backend are deployed as separate services.
export function registerApiRoutes(app: express.Express, baseDir: string) {
  // Chat history persistence
  const historyDir = path.join(baseDir, "data", "history");
  fs.mkdirSync(historyDir, { recursive: true });

  function historyPath(user: string): string {
    const safe = user.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(historyDir, `${safe}.json`);
  }

  function loadHistory(user: string): any[] {
    try {
      const p = historyPath(user);
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf-8"));
    } catch {}
    return [];
  }

  function saveHistory(user: string, msgs: any[]) {
    fs.writeFileSync(historyPath(user), JSON.stringify(msgs, null, 2), "utf-8");
  }

  // Local file-based Database Setup
  const dbDir = path.join(baseDir, "data");
  const dbPath = path.join(dbDir, "analysis_db.json");

  // Ensure DB file and folder exist on startup
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify({}, null, 2), "utf-8");
  }

  // GET Endpoint to fetch all logged Root Causes & Action Plans
  app.get("/api/analysis", (req, res) => {
    try {
      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        res.json(JSON.parse(fileContent));
      } else {
        res.json({});
      }
    } catch (error: any) {
      console.error("Database read error:", error);
      res.status(500).json({ error: "Failed to read local database", details: error.message });
    }
  });

  // POST Endpoint to update/append logs
  const analysisSchema = z.record(
    z.string().min(1).max(200),
    z.object({}).passthrough(),
  );

  app.post("/api/analysis", (req, res) => {
    try {
      const parsed = analysisSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid analysis data format", details: parsed.error.issues });
      }
      const updates = parsed.data;
      let database: any = {};

      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        database = JSON.parse(fileContent);
      }

      // Merge current backend data with incoming updates
      const updatedDatabase = {
        ...database,
        ...updates
      };

      const nextContent = JSON.stringify(updatedDatabase, null, 2);
      const currentContent = fs.existsSync(dbPath)
        ? fs.readFileSync(dbPath, "utf-8")
        : "";

      if (currentContent !== nextContent) {
        fs.writeFileSync(dbPath, nextContent, "utf-8");
      }

      res.json({ success: true, count: Object.keys(updatedDatabase).length });
    } catch (error: any) {
      console.error("Database write error:", error);
      res.status(500).json({ error: "Failed to save to local database", details: error.message });
    }
  });

  // Chat history endpoints
  app.get("/api/ai/history", (req, res) => {
    const user = (req.query.user as string) || "default";
    res.json({ messages: loadHistory(user) });
  });

  app.post("/api/ai/history", (req, res) => {
    const { user, messages } = req.body;
    if (!user || !messages) return res.status(400).json({ error: "Missing user or messages" });
    saveHistory(user, messages);
    res.json({ ok: true });
  });

  app.delete("/api/ai/history", (req, res) => {
    const user = (req.query.user as string) || "default";
    saveHistory(user, []);
    res.json({ ok: true });
  });

  // Allowed Jira API path prefixes — defense-in-depth against arbitrary proxying
  const ALLOWED_JIRA_PATHS = [
    "/rest/api/2/myself",
    "/rest/api/2/search",
    "/rest/api/2/issue/",
    "/rest/agile/1.0/sprint/",
    "/rest/agile/1.0/backlog/",
  ];

  // Jira Proxy Endpoint
  app.post("/api/jira/proxy", async (req, res) => {
    const { email, token, authMode, method, path: jiraPath, params, data } = req.body;

    if (!jiraPath || typeof jiraPath !== "string") {
      return res.status(400).json({ error: "Missing or invalid Jira path" });
    }

    if (!ALLOWED_JIRA_PATHS.some((prefix) => jiraPath.startsWith(prefix))) {
      return res.status(403).json({ error: "Disallowed Jira API path" });
    }

    // Always use the fixed Jira URL
    const baseUrl = "https://jira.technica-engineering.net";

    if (!token) {
      return res.status(400).json({ error: "Missing Jira Token" });
    }

    // Determine auth header.
    //
    // `authMode` decides this, NOT the presence of `email`. The username is identity
    // (it drives the client-side admin gate) and is sent in every request, so it says
    // nothing about how to authenticate. Keeping the two coupled meant that wanting
    // admin forced Basic auth, which routes through Jira Data Center's Seraph
    // form-login layer — the layer that CAPTCHA-locks an account after repeated
    // failed logins. A PAT sent as Bearer bypasses Seraph entirely and cannot trip it.
    //
    // Legacy configs saved before `authMode` existed have no such field; fall back to
    // the old behaviour (Basic when a username is present) so they keep working.
    const useBearer = authMode ? authMode === "bearer" : !email;

    let authHeader = "";
    if (useBearer) {
      authHeader = `Bearer ${token}`;
    } else {
      // Basic auth: username:password (or username:PAT on instances that allow it)
      authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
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

      // If the error is an HTML page (common on Data Center 401s), send a clean JSON error.
      // Data Center puts the real reason in Seraph headers, not the body — surface those
      // instead of a generic message, otherwise the cause is invisible to the client.
      if (typeof errorData === 'string' && (errorData.includes('<!doctype html>') || errorData.includes('<html>'))) {
        const headers = error.response?.headers || {};
        const loginReason = headers['x-seraph-loginreason'];
        const deniedReason = headers['x-authentication-denied-reason'];

        let details = `The Jira server returned an error (Status ${status}). This often happens with Data Center when auth fails or a firewall blocks the request.`;

        if (typeof deniedReason === 'string' && deniedReason.includes('CAPTCHA_CHALLENGE')) {
          // Jira locks the account after repeated failed logins and stops evaluating
          // credentials entirely. Retrying re-arms the lock, so tell the user to stop.
          details =
            "Jira has locked this account behind a CAPTCHA after repeated failed logins, " +
            "and is no longer checking credentials at all. Log in manually at " +
            `${baseUrl}/login.jsp and solve the CAPTCHA to reset it. Do not retry until then — ` +
            "each attempt keeps the lock active. Using a Personal Access Token (leave the " +
            "username blank to send it as a Bearer token) avoids this lockout entirely.";
        } else if (loginReason === 'AUTHENTICATED_FAILED' || status === 401) {
          details = `Jira rejected the credentials (Status ${status}). Check the username and token/password.`;
        }

        return res.status(status).json({
          error: "Jira Connection Error",
          details,
          loginReason: loginReason || undefined,
          deniedReason: deniedReason || undefined,
        });
      }

      res.status(status).json(errorData || { error: error.message || "Failed to connect to Jira" });
    }
  });

  // AI Ask Endpoint with MCP Atlassian tool calling
  app.post("/api/ai/ask", async (req, res) => {
    try {
      const { prompt, user } = req.body;
      if (!prompt) return res.status(400).json({ error: "Missing prompt" });

      await connectMCP();
      const toolsList = await listMCPTools();
      const rawHistory = user ? loadHistory(user) : [];
      const history = rawHistory.map((m: any) => ({
        ...m,
        role: m.role === "bot" ? "assistant" : m.role,
      }));

      const tools = toolsList.map((t: any) => ({
        type: "function" as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      }));

      const messages: any[] = [
        {
          role: "system",
          content: "You are a Jira assistant. Use the available tools to fulfill the user's request. Be concise and helpful. When you use a tool, explain what you found.",
        },
        ...history.slice(-20),
        { role: "user", content: prompt },
      ];

      const client = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY || "",
        baseURL: process.env.OPENAI_BASE_URL || undefined,
      });

      let response = await client.chat.completions.create({
        model: "deep-thinking",
        messages,
        tools,
        tool_choice: "auto",
      });

      let choice = response.choices[0];
      let finalText = choice.message.content || "";
      const toolCallsUsed: { name: string; args: any; result: any }[] = [];

      while (choice.finish_reason === "tool_calls" && choice.message.tool_calls) {
        for (const tc of choice.message.tool_calls) {
          const tcall = tc as { id: string; function: { name: string; arguments: string } };
          let args: Record<string, unknown> = {};
          try { args = JSON.parse(tcall.function.arguments); } catch {}
          const result = await callMCPTool(tcall.function.name, args);
          toolCallsUsed.push({ name: tcall.function.name, args, result });
          messages.push(choice.message);
          messages.push({
            role: "tool",
            tool_call_id: tcall.id,
            content: JSON.stringify(result),
          });
        }
        response = await client.chat.completions.create({
          model: "deep-thinking",
          messages,
          tools,
          tool_choice: "auto",
        });
        choice = response.choices[0];
        if (choice.message.content) finalText = choice.message.content;
      }

      res.json({ response: finalText || "Done.", toolCalls: toolCallsUsed });
    } catch (error: any) {
      console.error("AI Ask Error:", error.message);
      res.status(500).json({ error: "AI request failed", details: error.message });
    }
  });

  // AI Chat Endpoint (proxies to OpenAI — keeps API key server-side)
  app.post("/api/ai/chat", async (req, res) => {
    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Missing or empty messages array" });
    }

    try {
      const client = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY || "",
        baseURL: process.env.OPENAI_BASE_URL || undefined,
      });
      const normalized = messages.map((m: any) => ({
        role: m.role === "model" ? "assistant" : m.role,
        content: m.content,
      }));
      const response = await client.chat.completions.create({
        model: "deep-thinking",
        messages: normalized,
      });
      res.json({ response: response.choices[0]?.message?.content || "" });
    } catch (error: any) {
      console.error("AI Chat Error:", error.message);
      res.status(500).json({ error: "AI request failed", details: error.message });
    }
  });
}
