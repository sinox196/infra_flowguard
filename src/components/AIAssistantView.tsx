import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, User, Bot, Loader2, EthernetPort, Network } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export const AIAssistantView: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async (text?: string) => {
    const messageText = text || input;
    if (!messageText.trim() || isLoading) return;

    const userMessage: Message = {
      id: Math.random().toString(36).substr(2, 9),
      role: 'user',
      content: messageText,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: messageText }),
      });

      if (!response.ok) throw new Error('Failed to fetch AI response');
      const data = await response.json();

      const assistantMessage: Message = {
        id: Math.random().toString(36).substr(2, 9),
        role: 'assistant',
        content: data.content,
        timestamp: new Date(),
      };

      if (data.warning) {
        // Add a system notice message
        const noticeMessage: Message = {
          id: 'notice-' + Math.random().toString(36).substr(2, 9),
          role: 'assistant',
          content: `⚠️ [System Notice]: ${data.warning}`,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage, noticeMessage]);
      } else {
        setMessages((prev) => [...prev, assistantMessage]);
      }
    } catch (error: any) {
      console.error('Chat Error:', error);
      const errorMessage: Message = {
        id: Math.random().toString(36).substr(2, 9),
        role: 'assistant',
        content: "I'm sorry, I encountered an error while connecting to the engineering GPT service. Please verify the API connection in settings.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const PRESETS = [
    { label: "Automotive Ethernet Summary", query: "Write a short summary of Automotive Ethernet.", icon: <Sparkles size={14} /> },
    { label: "DOIP vs SOME/IP", query: "Explain the differences between DOIP and SOME/IP in automotive networks.", icon: <Network size={14} /> },
    { label: "CAN-FD Features", query: "What are the key improvements of CAN-FD over classic CAN?", icon: <Sparkles size={14} /> }
  ];

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto w-full bg-slate-50/50 rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      {/* Header Info */}
      <div className="bg-white p-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
            <Bot size={24} />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 tracking-tight">Engineering Support GPT</h3>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></div>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Model: Deep-Thinking (Technica Internal)</p>
            </div>
          </div>
        </div>
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center p-8">
            <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 mb-4">
              <Sparkles size={32} />
            </div>
            <h4 className="text-lg font-bold text-slate-800 mb-2">How can I help with your engineering tasks?</h4>
            <p className="text-sm text-slate-500 mb-8 max-w-md">
              Ask about communication protocols, hardware specifications, or summarize technical documentation.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 w-full">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => handleSendMessage(preset.query)}
                  className="flex flex-col items-center p-4 bg-white border border-slate-200 rounded-xl hover:border-blue-400 hover:shadow-md transition-all group"
                >
                  <div className="text-blue-500 mb-2 group-hover:scale-110 transition-transform">
                    {preset.icon}
                  </div>
                  <span className="text-xs font-bold text-slate-700">{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "flex gap-4",
                m.role === 'user' ? "flex-row-reverse" : "flex-row"
              )}
            >
              <div className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm",
                m.role === 'user' ? "bg-slate-800 text-white" : "bg-blue-100 text-blue-600 border border-blue-200"
              )}>
                {m.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div className={cn(
                "max-w-[80%] rounded-2xl p-4 shadow-sm text-sm leading-relaxed",
                m.role === 'user' 
                  ? "bg-slate-800 text-white rounded-tr-none" 
                  : "bg-white border border-slate-200 text-slate-700 rounded-tl-none"
              )}>
                <div className="whitespace-pre-wrap">{m.content}</div>
                <div className={cn(
                  "mt-2 text-[9px] font-bold uppercase tracking-wider",
                  m.role === 'user' ? "text-slate-400" : "text-slate-400"
                )}>
                  {m.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        
        {isLoading && (
          <div className="flex gap-4">
            <div className="w-8 h-8 bg-blue-100 text-blue-600 border border-blue-200 rounded-lg flex items-center justify-center shrink-0 animate-pulse">
              <Bot size={16} />
            </div>
            <div className="bg-white border border-slate-200 p-4 rounded-2xl rounded-tl-none shadow-sm flex items-center gap-2">
              <Loader2 size={16} className="animate-spin text-blue-500" />
              <span className="text-xs font-medium text-slate-500 italic">Technica GPT is thinking...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-white border-t border-slate-200">
        <form 
          onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your engineering question..."
            className="flex-1 bg-slate-100 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className={cn(
              "p-3 rounded-xl flex items-center justify-center transition-all",
              input.trim() && !isLoading 
                ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20 hover:scale-105 active:scale-95" 
                : "bg-slate-100 text-slate-400 cursor-not-allowed"
            )}
          >
            <Send size={18} />
          </button>
        </form>
        <p className="mt-2 text-[10px] text-center text-slate-400 font-medium">
          Internal access to GPT-4 Engineering Model. Data stays within the Technica network perimeter.
        </p>
      </div>
    </div>
  );
};
