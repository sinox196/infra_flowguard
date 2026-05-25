import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  LayoutDashboard, 
  Shield,
  RefreshCw, 
  AlertOctagon, 
  AlertTriangle,
  HelpCircle, 
  Clock, 
  Settings,
  ChevronRight,
  ChevronDown,
  Check,
  Download,
  BrainCircuit,
  LogOut,
  CheckCircle2,
  XCircle,
  ArrowDown,
  Menu,
  X as CloseIcon,
  Search,
  X,
  Sun,
  Moon,
  Layers,
  BarChart as BarChartIcon,
  LineChart as LineChartIcon,
  Filter,
  Calendar,
  Archive,
  ArrowRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import { JiraConfig, JiraIssue, CarryOverData, Sprint } from './types/jira';
import { testConnection, searchIssues, getChangelog, updateIssue, moveIssueToSprint, moveIssueToBacklog, addIssueComment } from './lib/jira';
import { SprintPlanning } from './components/SprintPlanning';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { 
  LineChart, Line, AreaChart, Area, BarChart, Bar, 
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend, ScatterChart, Scatter, ZAxis 
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import axios from 'axios';

// Utility for Tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Utility for ticket links
function getJiraLink(baseUrl: string, key: string) {
  const cleanUrl = baseUrl.replace(/\/$/, "");
  return `${cleanUrl}/browse/${key}`;
}

function getRelativeTime(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  const diffInDays = Math.floor(diffInSeconds / 86400);
  
  if (diffInDays === 0) return 'Today';
  if (diffInDays === 1) return 'Yesterday';
  return `${diffInDays} days ago`;
}

const STATUS_COLORS: Record<string, string> = {
  'To Do': '#94A3B8',
  'Backlog': '#64748B',
  'In Progress': '#3B82F6',
  'Done': '#10B981',
  'Resolved': '#34D399',
  'Closed': '#059669',
  'Rejected': '#EF4444',
  'Reopened': '#F59E0B',
  'Waiting for Customer Validation': '#8B5CF6'
};

const getStatusColor = (status: string, index: number) => {
  return STATUS_COLORS[status] || `hsl(${(index * 137.5) % 360}, 70%, 50%)`;
};

interface IssueRowProps { 
  issue: JiraIssue; 
  feedback: { notes: any[]; isBlocked: boolean }; 
  updateFeedback: (updates: any) => void;
  jiraUrl: string;
  q2Labels: string[];
  onMoveBacklog: (id: string, comment: string) => void;
}

const IssueExplorerRow: React.FC<IssueRowProps> = ({ 
  issue, 
  feedback, 
  updateFeedback, 
  jiraUrl, 
  q2Labels,
  onMoveBacklog
}) => {
  const [newNote, setNewNote] = useState('');
  const [isExpandingBacklog, setIsExpandingBacklog] = useState(false);
  const [backlogComment, setBacklogComment] = useState('');

  const addNote = () => {
    if (!newNote.trim()) return;
    const note = {
      id: Math.random().toString(36).substr(2, 9),
      text: newNote.trim(),
      date: new Date().toLocaleString()
    };
    updateFeedback({ notes: [...(feedback.notes || []), note] });
    setNewNote('');
  };

  const removeNote = (noteId: string) => {
    updateFeedback({ notes: (feedback.notes || []).filter((n: any) => n.id !== noteId) });
  };

  const matchingLabels = issue.fields.labels?.filter(l => q2Labels.includes(l)) || [];

  return (
    <tr key={issue.id} className={cn(
      "hover:bg-slate-50 transition-colors group border-b border-slate-50",
      feedback.isBlocked && "bg-red-50/40 hover:bg-red-50/60"
    )}>
      <td className="px-4 py-5 font-mono text-sm text-blue-600 font-bold border-b border-slate-50">
        <a href={getJiraLink(jiraUrl, issue.key)} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {issue.key}
        </a>
      </td>
      <td className="px-4 py-5 text-sm font-medium text-slate-700 max-w-[300px] border-b border-slate-50">
        <div className="flex flex-col gap-1">
          <p className="line-clamp-2 group-hover:line-clamp-none transition-all">
            {issue.fields.summary}
          </p>
          {matchingLabels.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {matchingLabels.map((label, idx) => (
                <span key={`${issue.id}-label-${label}-${idx}`} className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-[9px] font-black uppercase border border-orange-200">
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        <span className={cn(
          "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-tight",
          issue.fields.status?.statusCategory?.name === 'Done' ? "bg-emerald-100 text-emerald-700" :
          issue.fields.status?.statusCategory?.name === 'In Progress' ? "bg-blue-100 text-blue-700" :
          "bg-slate-100 text-slate-600"
        )}>
          {issue.fields.status?.name}
        </span>
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
          <Clock size={10} className="text-slate-400" />
          {getRelativeTime(issue.fields.updated)}
        </div>
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        {(() => {
          const now = new Date();
          const updatedDate = new Date(issue.fields.updated);
          const daysIdle = Math.floor((now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24));
          
          const statusChanges = (issue.changelog?.histories || [])
            .filter(h => h.items.some(item => item.field === 'status'))
            .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());
          
          const lastStatusChange = statusChanges.length > 0 ? new Date(statusChanges[0].created) : null;
          const daysSinceStatusChange = lastStatusChange ? Math.floor((now.getTime() - lastStatusChange.getTime()) / (1000 * 60 * 60 * 24)) : daysIdle;
          const finalDaysIdle = Math.max(daysIdle, daysSinceStatusChange);

          if (issue.fields.status?.statusCategory?.name === 'Done') {
            return <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">-</span>;
          }

          return (
            <span className={cn(
              "text-[10px] font-black px-2 py-0.5 rounded-full",
              finalDaysIdle > 14 ? "bg-red-100 text-red-600" : 
              finalDaysIdle > 7 ? "bg-orange-100 text-orange-600" : 
              "bg-slate-100 text-slate-500"
            )}>
              {finalDaysIdle}d
            </span>
          );
        })()}
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        <span className={cn(
          "text-[10px] font-bold px-2 py-0.5 rounded",
          issue.fields.priority?.name === 'Blocker' || issue.fields.priority?.name === 'Critical' ? "bg-red-100 text-red-600" : "bg-slate-100 text-slate-500"
        )}>
          {issue.fields.priority?.name}
        </span>
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        <span className="text-xs text-slate-600 font-medium whitespace-nowrap">
          {issue.fields.assignee?.displayName || 'Unassigned'}
        </span>
      </td>
      <td className="px-4 py-5 text-right font-mono font-bold text-slate-600 border-b border-slate-50">
        {(issue.fields.customfield_10508 || issue.fields.customfield_10016 || issue.fields.customfield_10008 || issue.fields.customfield_10106 || '-')}
      </td>
      <td className="px-4 py-5 min-w-[300px] border-b border-slate-50">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input 
                type="checkbox"
                checked={feedback.isBlocked}
                onChange={(e) => updateFeedback({ isBlocked: e.target.checked })}
                className="w-4 h-4 rounded text-red-500 focus:ring-red-400 border-slate-300"
              />
              <span className="text-[10px] font-black text-red-600 uppercase tracking-widest">Flag as Blocked</span>
            </label>
          </div>
          
          <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-2">
            {feedback.notes?.map((note: any) => (
              <div key={note.id} className="bg-slate-50 border border-slate-100 p-2 rounded relative group/note">
                <p className="text-[11px] text-slate-700 leading-tight pr-4">{note.text}</p>
                <div className="flex justify-between items-center mt-1">
                  <span className="text-[8px] text-slate-400 uppercase font-bold tracking-wider">{note.date}</span>
                  <button 
                    onClick={() => removeNote(note.id)}
                    className="opacity-0 group-hover/note:opacity-100 transition-opacity text-slate-400 hover:text-red-500"
                  >
                    <X size={10} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input 
              type="text"
              placeholder="Add update..."
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              onKeyDown={(e) => (e.key === 'Enter' && addNote())}
              className="flex-1 text-[11px] bg-white border border-slate-200 rounded px-3 py-1.5 outline-none focus:border-blue-400 transition-all font-medium"
            />
            <button 
              onClick={addNote}
              className="bg-slate-100 hover:bg-slate-200 text-slate-600 p-1.5 rounded transition-all shrink-0"
            >
              <RefreshCw size={14} className={cn(newNote.trim() && "text-blue-500")} />
            </button>
          </div>
        </div>
      </td>
      <td className="px-4 py-5 border-b border-slate-50">
        <div className="flex flex-col gap-2 min-w-[200px]">
          {!isExpandingBacklog ? (
            <button 
              onClick={() => setIsExpandingBacklog(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-600 hover:bg-orange-100 transition-all text-[10px] font-black uppercase tracking-widest border border-orange-200/50"
            >
              <Archive size={12} />
              Move to Backlog
            </button>
          ) : (
            <div className="flex flex-col gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200 shadow-inner animate-in fade-in slide-in-from-top-1">
              <textarea 
                placeholder="Reason for move..."
                value={backlogComment}
                onChange={(e) => setBacklogComment(e.target.value)}
                className="w-full text-[10px] bg-white border border-slate-200 rounded p-2 outline-none focus:border-orange-400 transition-all min-h-[60px] resize-none font-medium"
                autoFocus
              />
              <div className="flex gap-2">
                <button 
                  onClick={() => {
                    if (backlogComment.trim()) {
                      onMoveBacklog(issue.id, backlogComment.trim());
                      setIsExpandingBacklog(false);
                      setBacklogComment('');
                    } else {
                      alert('Please provide a reason for moving to backlog');
                    }
                  }}
                  className="flex-1 px-2 py-1 rounded bg-orange-600 text-white text-[9px] font-black uppercase tracking-widest hover:bg-orange-700 transition-all"
                >
                  Confirm Move
                </button>
                <button 
                  onClick={() => {
                    setIsExpandingBacklog(false);
                    setBacklogComment('');
                  }}
                  className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-400 text-[9px] font-black uppercase underline decoration-2 underline-offset-2 hover:text-slate-600 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
};

const MultiSelectFilter = ({ 
  label, 
  options, 
  selected, 
  onChange,
  align = 'left'
}: { 
  label: string; 
  options: string[]; 
  selected: string[]; 
  onChange: (vals: string[]) => void;
  align?: 'left' | 'right'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleOption = (opt: string) => {
    if (selected.includes(opt)) {
      onChange(selected.filter(s => s !== opt));
    } else {
      onChange([...selected, opt]);
    }
  };

  return (
    <div className="flex flex-col gap-2 relative" ref={containerRef}>
      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{label}</span>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "text-[9px] w-full px-2 py-1 rounded border border-slate-200 outline-none bg-white flex items-center justify-between gap-1 min-h-[22px]",
          selected.length > 0 && "border-blue-300 ring-1 ring-blue-50 bg-blue-50/20"
        )}
      >
        <span className="truncate max-w-[80px]">
          {selected.length === 0 ? "All" : 
           selected.length === 1 ? selected[0] : 
           `${selected.length} selected`}
        </span>
        <ChevronDown size={10} className={cn("transition-transform", isOpen && "rotate-180")} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
            className={cn(
              "absolute z-[100] top-full mt-1 w-[160px] bg-white border border-slate-200 rounded-lg shadow-xl p-1",
              align === 'right' ? 'right-0' : 'left-0'
            )}
          >
            <div className="max-h-[200px] overflow-y-auto custom-scrollbar">
              <button 
                onClick={() => { onChange([]); setIsOpen(false); }}
                className="w-full text-left px-2 py-1.5 text-[10px] font-bold text-blue-600 hover:bg-slate-50 rounded flex items-center justify-between"
              >
                Clear All
                {selected.length === 0 && <Check size={10} />}
              </button>
              <div className="h-px bg-slate-100 my-1" />
              {options.map(opt => (
                <button
                  key={opt}
                  onClick={() => toggleOption(opt)}
                  className="w-full text-left px-2 py-1.5 text-[10px] text-slate-600 hover:bg-slate-50 rounded flex items-center justify-between gap-2"
                >
                  <span className="truncate">{opt}</span>
                  {selected.includes(opt) && <Check size={10} className="text-blue-500" />}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const PROJECTS = [
  { key: 'TEF', context: 'System Test IPBasis25', label: 'TEF' },
  { key: 'HOPE', context: 'System Test IPBasis25', label: 'HOPE' },
  { key: 'CIP', context: 'System Test IPBasis25', label: 'CIP' }
];

const TEF_COMPONENTS = [
  "Robot Connector",
  "Simulations",
  "Core.API",
  "Core.CI",
  "Core.Comm",
  "Core.Comm.Calibration&Measurement",
  "Core.Comm.DataModel",
  "Core.Comm.ServiceOriented",
  "core.converters",
  "Core.Databex",
  "core.documentation",
  "Core.HAL",
  "Core.HAL.Logging&Tracing",
  "Core.HAL.TransportProtocols",
  "Core.Lifecycle",
  "Core.Manager.Configuration",
  "Core.Manager.Execution",
  "Core.Modules",
  "Core.Scheduler",
  "Core.SignalValues",
  "Core.Support",
  "Core.Testing",
  "Core.Utils",
  "Core.Wireshark"
];

// Sub-components
const Card = ({ children, className, title, onClick }: { children: React.ReactNode; className?: string; title?: string; onClick?: () => void }) => (
  <div className={cn("bg-white border border-slate-200 rounded-xl p-6 shadow-sm", className)} onClick={onClick}>
    {title && <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-4">{title}</h3>}
    {children}
  </div>
);

const StatCard = ({ title, value, icon: Icon, trend, color, trendColor = "text-emerald-500", onClick, progress = 60 }: { title: string; value: string | number; icon: any; trend?: string; color: string; trendColor?: string; onClick?: () => void; progress?: number }) => (
  <Card 
    className={cn(
      "flex flex-col gap-1 transition-all duration-200", 
      onClick && "cursor-pointer hover:border-blue-400 hover:shadow-md active:scale-[0.98]"
    )}
    onClick={onClick}
  >
    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">{title}</p>
    <div className="flex items-baseline gap-2">
      <h3 className="text-2xl font-bold text-slate-800">{value}</h3>
      {trend && <span className={cn("text-xs font-medium", trendColor)}>{trend}</span>}
    </div>
    <div className="w-full h-1 bg-slate-100 mt-3 rounded-full overflow-hidden">
      <div className={cn("h-full", color)} style={{ width: `${progress}%` }}></div>
    </div>
  </Card>
);

const ComponentFilter = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <select 
    value={value} 
    onChange={(e) => onChange(e.target.value)}
    className="text-[10px] bg-white border border-slate-200 rounded px-2 py-1 outline-none text-slate-600 font-medium shrink-0 max-w-[120px]"
  >
    <option value="All">All Components</option>
    {TEF_COMPONENTS.map(c => <option key={c} value={c}>{c}</option>)}
  </select>
);

const CustomMetricTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const issues = data.issues || [];
    return (
      <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200 min-w-[140px]">
        <p className="text-[10px] font-bold text-slate-500 uppercase mb-1 tracking-widest">{label}</p>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-400 font-medium">Total Tickets:</span>
          <span className="text-sm font-black text-white font-mono">{issues.length}</span>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-blue-400 font-bold italic animate-pulse">
          Click bar to explore IDs
        </div>
      </div>
    );
  }
  return null;
};

export default function App() {
  const [selectedProjectKey, setSelectedProjectKey] = useState('TEF');

  const selectedProject = useMemo(() => 
    PROJECTS.find(p => p.key === selectedProjectKey) || PROJECTS[0]
  , [selectedProjectKey]);

  const getSprints = (issue: JiraIssue): Sprint[] => {
    const fields = issue.fields;
    
    const extractFromValue = (val: any): Sprint[] => {
      if (!val) return [];
      if (Array.isArray(val)) return val.flatMap(extractFromValue);
      if (typeof val === 'object' && val !== null) {
        if (val.id && val.name) return [{ id: Number(val.id), name: val.name }];
        return [];
      }
      if (typeof val === 'string') {
        if (val.includes('id=')) {
          const idMatch = val.match(/id=([0-9]+)/);
          const nameMatch = val.match(/name=([^,\]]+)/);
          if (idMatch && nameMatch) return [{ id: parseInt(idMatch[1], 10), name: nameMatch[1] }];
        }
        // If it's just a number string
        if (!isNaN(Number(val)) && val.trim() !== "") {
          return [{ id: Number(val), name: `Sprint ${val}` }];
        }
        return [];
      }
      return [];
    };

    const rawSprints: Sprint[] = [];
    Object.keys(fields).forEach(key => {
      const lowerKey = key.toLowerCase();
      if (lowerKey === 'sprint' || lowerKey.includes('customfield_10020') || lowerKey.includes('customfield_10500')) {
        extractFromValue(fields[key]).forEach(s => rawSprints.push(s));
      }
    });

    const unique: Sprint[] = [];
    const seen = new Set<number>();
    for (let i = rawSprints.length - 1; i >= 0; i--) {
      if (!seen.has(rawSprints[i].id)) {
        unique.unshift(rawSprints[i]);
        seen.add(rawSprints[i].id);
      }
    }
    return unique;
  };

  const getSprintNames = (issue: JiraIssue): string[] => {
    return getSprints(issue).map(s => s.name);
  };

  const [view, setView] = useState<'dashboard' | 'carryover' | 'backlog' | 'estimation' | 'old' | 'settings' | 'tef_metrics' | 'sprint_explorer' | 'sprint_planning' | 'pi_planning'>('dashboard');
  const [stickyMetric, setStickyMetric] = useState<{ month: string; issues: JiraIssue[]; type: string } | null>(null);
  const [config, setConfig] = useState<JiraConfig | null>(() => {
    const saved = localStorage.getItem('jira_config');
    return saved ? JSON.parse(saved) : null;
  });

  // Ensure user role only sees permitted views
  useEffect(() => {
    if (config?.role === 'user' && !['dashboard', 'tef_metrics', 'settings'].includes(view)) {
      setView('dashboard');
    }
  }, [view, config]);
  const [isSidebarOpen, setSidebarOpen] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Component Filters for TEF Metrics
  const [noRegComp, setNoRegComp] = useState<string[]>([]);
  const [rejComp, setRejComp] = useState<string[]>([]);
  const [confRegComp, setConfRegComp] = useState<string[]>([]);
  const [potRegComp, setPotRegComp] = useState<string[]>([]);
  const [resCreatedComp, setResCreatedComp] = useState<string[]>([]);
  const [resPriorityComp, setResPriorityComp] = useState<string[]>([]);
  const [resIssueTypeComp, setResIssueTypeComp] = useState<string[]>([]);
  const resPriorityMetric = 'count' as const;
  const resPriorityChartType = 'pie' as const;

  const [tefStartDate, setTefStartDate] = useState<string>('');
  const [tefEndDate, setTefEndDate] = useState<string>('');
  const [q2MetricView, setQ2MetricView] = useState<'achieved' | 'remaining' | null>(null);
  const [selectedQ2Label, setSelectedQ2Label] = useState<string | null>(null);
  const [tefGlobalMonth, setTefGlobalMonth] = useState('All');

  const [showProposals, setShowProposals] = useState(false);
  const [selectedSprint, setSelectedSprint] = useState('All');
  const [selectedExplorerComp, setSelectedExplorerComp] = useState('All');

  const [sprintPlanningSprint, setSprintPlanningSprint] = useState<Sprint | null>(null);
  const [sprintPlanningComp, setSprintPlanningComp] = useState('All');
  const [sprintPlanningAssignees, setSprintPlanningAssignees] = useState<string[]>([]);

  const [analysisCompFilter, setAnalysisCompFilter] = useState('All');
  const [issueFeedback, setIssueFeedback] = useState<Record<string, { notes: { id: string, text: string, date: string }[], isBlocked: boolean }>>(() => {
    const saved = localStorage.getItem('issue_feedback');
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    // Migration check for old data structure
    Object.keys(parsed).forEach(id => {
      if (parsed[id].comment !== undefined && !parsed[id].notes) {
        parsed[id].notes = parsed[id].comment ? [{ id: Math.random().toString(36).substr(2, 9), text: parsed[id].comment, date: parsed[id].date || new Date().toLocaleString() }] : [];
        delete parsed[id].comment;
        delete parsed[id].date;
      }
    });
    return parsed;
  });

  const [explorerColumnFilters, setExplorerColumnFilters] = useState<{
    key: string;
    summary: string;
    status: string[];
    priority: string[];
    assignee: string[];
    estimate: string[];
    isBlocked: string;
  }>({
    key: '',
    summary: '',
    status: [],
    priority: [],
    assignee: [],
    estimate: [],
    isBlocked: 'All'
  });

  const [masterLinkIssue, setMasterLinkIssue] = useState<JiraIssue | null>(null);
  const [linkedIssuesData, setLinkedIssuesData] = useState<JiraIssue[]>([]);
  const [unplannedInfraIssues, setUnplannedInfraIssues] = useState<JiraIssue[]>([]);

  useEffect(() => {
    if (config && (view === 'tef_metrics' || view === 'pi_planning')) {
      const fetchGlobalMetrics = async () => {
        try {
          // Fetch the master tracking ticket
          if (!masterLinkIssue) {
            const issues = await searchIssues(config, 'key=SYST-9065', ['issuelinks']);
            if (issues && issues.length > 0) {
              const master = issues[0];
              setMasterLinkIssue(master);
              
              const links = master.fields.issuelinks || [];
              const keys = links.map(l => l.inwardIssue?.key || l.outwardIssue?.key).filter(Boolean) as string[];
              
              if (keys.length > 0) {
                const linked = await searchIssues(config, `key in (${keys.join(',')})`);
                setLinkedIssuesData(linked);
              }
            }
          }

          // Fetch Unplanned Infra issues
          const unplanned = await searchIssues(config, 'labels = "Unplanned_Q2_26_Infra"');
          setUnplannedInfraIssues(unplanned);
        } catch (error) {
          console.error("Failed to fetch global metrics data:", error);
        }
      };
      fetchGlobalMetrics();
    }
  }, [config, view, masterLinkIssue]);

  useEffect(() => {
    localStorage.setItem('issue_feedback', JSON.stringify(issueFeedback));
  }, [issueFeedback]);

  // Data State
  const [allIssues, setAllIssues] = useState<JiraIssue[]>([]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Persistent storage
  useEffect(() => {
    if (config) {
      localStorage.setItem('jira_config', JSON.stringify(config));
    }
  }, [config]);

  const isEstimated = (issue: JiraIssue) => {
    const f = issue.fields;
    // Common Story Points custom field IDs for Cloud and Data Center
    const storyPointFields = [
      'customfield_10016', 'customfield_10008', 'customfield_10004', 
      'customfield_10002', 'customfield_10005', 'customfield_10106', 
      'customfield_10010', 'customfield_10006', 'customfield_10101',
      'customfield_10009', 'customfield_10011', 'customfield_10206',
      'customfield_10003', 'customfield_11000', 'customfield_10508'
    ];

    for (const field of storyPointFields) {
      const val = f[field];
      if (val !== undefined && val !== null && val !== "") {
        // Ensure it's treated as estimated if it has any legitimate story point value
        return true;
      }
    }

    return false;
  };

  const onMoveIssue = async (issueId: string, targetSprintId: number | null, comment?: string) => {
    if (targetSprintId === null) {
      setShowProposals(true);
    }

    // Optimistic Update
    setAllIssues(prev => prev.map(issue => {
      if (issue.id === issueId) {
        const updatedIssue = { ...issue };
        if (targetSprintId !== null) {
          // Find the sprint name from uniqueSprints
          const sprintObj = uniqueSprints.find(s => s.id === targetSprintId) || { name: `Sprint ${targetSprintId}`, id: targetSprintId };
          
          updatedIssue.fields.sprint = [sprintObj];
          Object.keys(updatedIssue.fields).forEach(k => {
              const lk = k.toLowerCase();
              if (lk.includes('customfield_10020') || lk.includes('customfield_10500')) {
                  updatedIssue.fields[k] = [sprintObj];
              }
          });
        } else {
          // Clear all sprint related fields
          updatedIssue.fields.sprint = [];
          Object.keys(updatedIssue.fields).forEach(k => {
              const lk = k.toLowerCase();
              if (lk.includes('customfield_10020') || lk.includes('customfield_10500') || lk === 'sprint') {
                  updatedIssue.fields[k] = null;
              }
          });

          // Add locally tracked comment if any
          if (comment) {
            const note = {
              id: Math.random().toString(36).substr(2, 9),
              text: `Move to Backlog: ${comment}`,
              date: new Date().toLocaleString()
            };
            setIssueFeedback(prev => {
              const current = prev[issueId] || { notes: [], isBlocked: false };
              return {
                ...prev,
                [issueId]: { ...current, notes: [...current.notes, note] }
              };
            });
          }
        }
        return updatedIssue;
      }
      return issue;
    }));

    if (!config) return;

    try {
      if (targetSprintId === null) {
        if (comment) {
           console.log(`Adding move comment to issue ${issueId}`);
           await addIssueComment(config, issueId, comment);
        }
        console.log(`Moving issue ${issueId} to Backlog via Agile API`);
        await moveIssueToBacklog(config, [issueId]);
      } else {
        console.log(`Moving issue ${issueId} to Sprint ID ${targetSprintId} via Agile API`);
        await moveIssueToSprint(config, targetSprintId, [issueId]);
      }
    } catch (error) {
      console.error("Failed to sync move to Jira:", error);
    }
  };

  const onAssignIssue = async (issueId: string, assignee: { displayName: string, accountId?: string, name?: string }) => {
    // Optimistic Update
    setAllIssues(prev => prev.map(issue => {
      if (issue.id === issueId) {
        return {
          ...issue,
          fields: {
            ...issue.fields,
            assignee: {
              ...issue.fields.assignee,
              displayName: assignee.displayName,
              accountId: assignee.accountId,
              name: assignee.name
            }
          }
        };
      }
      return issue;
    }));

    if (!config) return;

    try {
      console.log(`Assigning issue ${issueId} to ${assignee.displayName}`);
      await updateIssue(config, issueId, {
        fields: {
          assignee: assignee.accountId ? { accountId: assignee.accountId } : (assignee.name ? { name: assignee.name } : { name: assignee.displayName })
        }
      });
    } catch (error) {
      console.error("Failed to sync assignment to Jira:", error);
    }
  };

  const fetchData = async (isSilent = false) => {
    if (!config) return;
    if (!isSilent) setIsLoading(true);
    try {
      // Fetch Main Issue Dataset for the selected project
      const jql = `project=${selectedProject.key}`;
      const issues = await searchIssues(config, jql, ['changelog', 'sprint']);
      if (!issues || !Array.isArray(issues)) {
        throw new Error(`Invalid response from Jira: No issues found. Ensure project ${selectedProject.key} exists.`);
      }
      setAllIssues(issues);

      setLastRefreshed(new Date());
    } catch (error: any) {
      console.error("Fetch Data Error:", error);
      if (!isSilent) {
        alert(error.error || error.message || "Failed to fetch data from Jira. Check console for details.");
      }
    } finally {
      if (!isSilent) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (config) {
      fetchData(false); // Initial load or project switch is NOT silent
      const interval = setInterval(() => fetchData(true), 10 * 60 * 1000); // 10 min refresh is silent
      return () => clearInterval(interval);
    }
  }, [config, selectedProjectKey]);

  // Derived Filters
  const filteredIssuesForAnalysis = useMemo(() => {
    // Filter by the project's context (e.g. "System Test IPBasis25")
    const base = allIssues.filter(i => {
      if (!i || !i.fields) return false;
      const val = i.fields.customfield_10900;
      const contextVal = (typeof val === 'object' && val !== null) ? (val.value || val.name || val.id) : val;
      return contextVal === selectedProject.context;
    });
    
    if (analysisCompFilter === 'All') return base;
    return base.filter(issue => 
      issue.fields.components?.some((c: any) => c.name === analysisCompFilter)
    );
  }, [allIssues, analysisCompFilter, selectedProject]);

  const carryOverData = useMemo(() => {
    const carryOvers: CarryOverData[] = [];
    for (const issue of filteredIssuesForAnalysis) {
      const names = getSprintNames(issue);
      // Only count as carry-over if it has been in more than one sprint
      if (names.length > 1) {
        carryOvers.push({
          issue,
          transfers: names.length - 1,
          history: names,
          initialSprint: names[0],
          currentSprint: names[names.length - 1],
          risk: names.length > 3 ? 'red' : names.length > 2 ? 'orange' : 'green'
        });
      }
    }
    return carryOvers;
  }, [filteredIssuesForAnalysis]);

  const criticalBacklog = useMemo(() => filteredIssuesForAnalysis.filter(i => 
    (i.fields.priority?.name === 'Critical' || i.fields.priority?.name === 'Blocker') &&
    ['Backlog', 'To Do', 'Open'].includes(i.fields.status?.statusCategory?.name || '')
  ), [filteredIssuesForAnalysis]);

  const missingEstimation = useMemo(() => filteredIssuesForAnalysis.filter(i => {
    const hasSprint = i.fields.customfield_10500 && (Array.isArray(i.fields.customfield_10500) ? i.fields.customfield_10500.length > 0 : true);
    return hasSprint && !isEstimated(i);
  }), [filteredIssuesForAnalysis]);

  const oldTickets = useMemo(() => filteredIssuesForAnalysis.filter(i => {
    const age = (Date.now() - new Date(i.fields.created).getTime()) / (1000 * 60 * 60 * 24);
    const isUnresolved = !i.fields.resolution;
    return age > 30 && isUnresolved;
  }), [filteredIssuesForAnalysis]);

  // TEF Specific Metrics
  const isInTefRange = useCallback((dateStr: string | null | undefined) => {
    if (!dateStr) return false;
    const date = new Date(dateStr);
    
    // Check if it's a valid date
    if (isNaN(date.getTime())) return false;
    
    if (tefGlobalMonth !== 'All') {
      const m = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (m !== tefGlobalMonth) return false;
    }
    
    if (tefStartDate) {
      const start = new Date(tefStartDate);
      start.setHours(0, 0, 0, 0);
      if (date < start) return false;
    }
    
    if (tefEndDate) {
      const end = new Date(tefEndDate);
      end.setHours(23, 59, 59, 999);
      if (date > end) return false;
    }
    
    return true;
  }, [tefStartDate, tefEndDate, tefGlobalMonth]);

  const linkedIssuesMetrics = useMemo(() => {
    if (!masterLinkIssue) return null;

    const resolutionStats: Record<string, { value: number; issues: JiraIssue[] }> = {};
    linkedIssuesData.forEach(issue => {
      const res = issue.fields?.resolution?.name || 'Unresolved';
      if (!resolutionStats[res]) {
        resolutionStats[res] = { value: 0, issues: [] };
      }
      resolutionStats[res].value += 1;
      resolutionStats[res].issues.push(issue);
    });

    const pieData = Object.entries(resolutionStats)
      .map(([name, data]) => ({ name, value: data.value, issues: data.issues }))
      .sort((a, b) => b.value - a.value);
    
    return {
      total: linkedIssuesData.length,
      pieData,
      parentKey: 'SYST-9065'
    };
  }, [masterLinkIssue, linkedIssuesData]);

  const tefFilteredIssues = useMemo(() => {
    return allIssues.filter(i => {
      if (!i || !i.fields) return false;
      // Filter by the project's context (e.g. "System Test IPBasis25")
      const val = i.fields.customfield_10900;
      const contextVal = (typeof val === 'object' && val !== null) ? (val.value || val.name || val.id) : val;
      if (contextVal !== selectedProject.context) return false;

      const resDate = i.fields.resolutiondate || (i.fields.status?.statusCategory?.name === 'Done' ? i.fields.updated : null);
      // Use resolution date if available, otherwise fallback to updated date for current/active context
      const dateToFilterBy = resDate || i.fields.updated;
      return isInTefRange(dateToFilterBy);
    });
  }, [allIssues, isInTefRange, selectedProject]);

  const unplannedIssues = useMemo(() => 
    tefFilteredIssues.filter(i => i.fields.labels?.includes('Unplanned_Q2_26_Infra')),
  [tefFilteredIssues]);
  
  const REJECTED_RESOLUTIONS = [
    'INCOMPLETE',
    'FALSE HANDLING OR CONFIGURATION',
    'REJECTED',
    "WON'T DO",
    'OBSOLETE',
    'NO INTEREST',
    'BECAME IRRELEVANT',
    'DECLINED',
    'OUT OF SCOPE'
  ];

  const rejectedIssues = useMemo(() => 
    tefFilteredIssues.filter(i => {
      const resName = i.fields.resolution?.name?.trim().toUpperCase();
      return resName && REJECTED_RESOLUTIONS.includes(resName);
    }),
  [tefFilteredIssues]);
  
  const confirmedRegressions = useMemo(() => tefFilteredIssues.filter(i => {
    const regField = i.fields.customfield_15300;
    const val = (typeof regField === 'object' && regField !== null) ? (regField.value || regField.name || regField.id) : regField;
    const isRegression = val?.toString().trim().toUpperCase() === 'YES';
    
    // Check for Resolution name "Resolved"
    const resName = i.fields.resolution?.name?.trim().toUpperCase();
    const isResolved = resName === 'RESOLVED';
    
    return isRegression && isResolved;
  }), [tefFilteredIssues]);

  const potentialRegressions = useMemo(() => tefFilteredIssues.filter(i => {
    const regField = i.fields.customfield_15300;
    const val = (typeof regField === 'object' && regField !== null) ? (regField.value || regField.name || regField.id) : regField;
    const isRegression = val?.toString().trim().toUpperCase() === 'YES';
    
    // Resolution name check
    const resName = i.fields.resolution?.name?.trim().toUpperCase();
    
    // Potential: is a regression but not strictly "Resolved" and not strictly in the rejected list
    const isRejected = resName && REJECTED_RESOLUTIONS.includes(resName);
    return isRegression && resName !== 'RESOLVED' && !isRejected;
  }), [tefFilteredIssues]);

  const noRegressionIssues = useMemo(() => tefFilteredIssues.filter(i => {
    const histories = i.changelog?.histories || [];
    const hasTag = histories.some(h => 
      h.items.some(item => 
        (item.field === 'customfield_15300' || item.field?.toLowerCase() === 'regression') && 
        (item.fromString?.trim().toUpperCase() === 'YES') && 
        (item.toString?.trim().toUpperCase() === 'NO')
      )
    );
    return hasTag;
  }), [tefFilteredIssues]);

  // Helper for monthly breakdown
  const getMonthlyBreakdown = useCallback((issues: JiraIssue[], dateGetter: (i: JiraIssue) => string | null | undefined = (i) => i?.fields?.resolutiondate || i?.fields?.updated) => {
    const months: { [monthKey: string]: { count: number, issues: JiraIssue[] } } = {};
    issues.filter(Boolean).forEach(i => {
      const dateStr = dateGetter(i);
      // Fallback for unresolved in breakdown if the specific dateGetter returns null
      const finalDateStr = dateStr || i.fields?.updated;
      if (!finalDateStr || !isInTefRange(finalDateStr)) return;

      const date = new Date(finalDateStr);
      if (isNaN(date.getTime())) return;

      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (!months[monthKey]) {
        months[monthKey] = { count: 0, issues: [] };
      }
      months[monthKey].count += 1;
      months[monthKey].issues.push(i);
    });
    return Object.entries(months).map(([month, data]) => ({ 
      month, 
      count: data.count, 
      issues: data.issues 
    })).sort((a, b) => a.month.localeCompare(b.month));
  }, [isInTefRange]);

  const noRegressionBreakdown = useMemo(() => {
    const filtered = noRegComp.length === 0 ? noRegressionIssues : noRegressionIssues.filter(i => i.fields.components?.some((c: any) => noRegComp.includes(c.name)));
    return getMonthlyBreakdown(filtered);
  }, [noRegressionIssues, noRegComp, getMonthlyBreakdown]);

  const rejectedBreakdown = useMemo(() => {
    const filtered = rejComp.length === 0 ? rejectedIssues : rejectedIssues.filter(i => i.fields.components?.some((c: any) => rejComp.includes(c.name)));
    return getMonthlyBreakdown(filtered, (i) => i.fields.resolutiondate || i.fields.updated);
  }, [rejectedIssues, rejComp, getMonthlyBreakdown]);

  const confirmedBreakdown = useMemo(() => {
    const filtered = confRegComp.length === 0 ? confirmedRegressions : confirmedRegressions.filter(i => i.fields.components?.some((c: any) => confRegComp.includes(c.name)));
    return getMonthlyBreakdown(filtered, (i) => i.fields.resolutiondate || i.fields.updated);
  }, [confirmedRegressions, confRegComp, getMonthlyBreakdown]);

  const potentialBreakdown = useMemo(() => {
    const filtered = potRegComp.length === 0 ? potentialRegressions : potentialRegressions.filter(i => i.fields.components?.some((c: any) => potRegComp.includes(c.name)));
    return getMonthlyBreakdown(filtered);
  }, [potentialRegressions, potRegComp, getMonthlyBreakdown]);

  const resolvedVsCreatedData = useMemo(() => {
    const baseIssues = resCreatedComp.length === 0 
      ? tefFilteredIssues 
      : tefFilteredIssues.filter(i => i.fields.components?.some((c: any) => resCreatedComp.includes(c.name)));
    
    const stats: { [month: string]: { created: number; resolved: number } } = {};
    
    baseIssues.forEach(issue => {
      // Tickets CREATED in range
      if (isInTefRange(issue.fields.created)) {
        const createdDate = new Date(issue.fields.created);
        const createdMonth = `${createdDate.getFullYear()}-${String(createdDate.getMonth() + 1).padStart(2, '0')}`;
        if (!stats[createdMonth]) stats[createdMonth] = { created: 0, resolved: 0 };
        stats[createdMonth].created += 1;
      }
      
      // Tickets RESOLVED in range
      const resDate = issue.fields.resolutiondate || (issue.fields.status?.statusCategory?.name === 'Done' ? issue.fields.updated : null);
      if (resDate && isInTefRange(resDate)) {
        const resolvedDate = new Date(resDate);
        const resolvedMonth = `${resolvedDate.getFullYear()}-${String(resolvedDate.getMonth() + 1).padStart(2, '0')}`;
        if (!stats[resolvedMonth]) stats[resolvedMonth] = { created: 0, resolved: 0 };
        stats[resolvedMonth].resolved += 1;
      }
    });

    return Object.entries(stats)
      .map(([month, counts]) => ({ month, ...counts }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [tefFilteredIssues, resCreatedComp, isInTefRange]);

  const mtfIsdRegressionsTrendData = useMemo(() => {
    const issues = tefFilteredIssues.filter(i => i.fields?.labels?.includes('MTF_ISD_Regression'));
    const stats: { [month: string]: { [status: string]: number } } = {};
    const statuses = new Set<string>();

    issues.forEach(issue => {
      const updatedDate = new Date(issue.fields.updated);
      const month = `${updatedDate.getFullYear()}-${String(updatedDate.getMonth() + 1).padStart(2, '0')}`;
      const status = issue.fields.status?.name || 'Unknown';
      statuses.add(status);
      if (!stats[month]) stats[month] = {};
      stats[month][status] = (stats[month][status] || 0) + 1;
    });

    const categories = Array.from(statuses).sort();
    const chartData = Object.entries(stats).map(([month, statusCounts]) => {
      const data: any = { month };
      categories.forEach(status => {
        data[status] = statusCounts[status] || 0;
      });
      data.issues = issues.filter(issue => {
        const d = new Date(issue.fields.updated);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === month;
      });
      return data;
    }).sort((a, b) => a.month.localeCompare(b.month));

    return { chartData, categories };
  }, [tefFilteredIssues]);

  const itIsdRegressionsTrendData = useMemo(() => {
    const issues = tefFilteredIssues.filter(i => i.fields?.labels?.includes('IT_ISD_Regression'));
    const stats: { [month: string]: { [status: string]: number } } = {};
    const statuses = new Set<string>();

    issues.forEach(issue => {
      const updatedDate = new Date(issue.fields.updated);
      const month = `${updatedDate.getFullYear()}-${String(updatedDate.getMonth() + 1).padStart(2, '0')}`;
      const status = issue.fields.status?.name || 'Unknown';
      statuses.add(status);
      if (!stats[month]) stats[month] = {};
      stats[month][status] = (stats[month][status] || 0) + 1;
    });

    const categories = Array.from(statuses).sort();
    const chartData = Object.entries(stats).map(([month, statusCounts]) => {
      const data: any = { month };
      categories.forEach(status => {
        data[status] = statusCounts[status] || 0;
      });
      data.issues = issues.filter(issue => {
        const d = new Date(issue.fields.updated);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === month;
      });
      return data;
    }).sort((a, b) => a.month.localeCompare(b.month));

    return { chartData, categories };
  }, [tefFilteredIssues]);

  const resolvedByPriorityData = useMemo(() => {
    const filtered = allIssues.filter(i => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === 'Done';
      const matchesComp = resPriorityComp.length === 0 || i.fields.components?.some((c: any) => resPriorityComp.includes(c.name));
      const resDate = i.fields.resolutiondate || i.fields.updated;
      return isDone && matchesComp && isInTefRange(resDate);
    });
    
    const monthlyStats: { [month: string]: any } = {};
    const priorities = ['Blocker', 'Critical', 'Major', 'Minor', 'Trivial', 'High', 'Mid', 'Medium', 'Low', 'Unspecified'];
    
    filtered.forEach(issue => {
      const resDate = issue.fields.resolutiondate || issue.fields.updated;
      const resDateObj = new Date(resDate);
      const month = `${resDateObj.getFullYear()}-${String(resDateObj.getMonth() + 1).padStart(2, '0')}`;
      const p = issue.fields.priority?.name || 'Unspecified';
      
      if (!monthlyStats[month]) {
        const base: any = { month };
        priorities.forEach(pKey => {
          base[pKey] = 0;
          base[`${pKey}_totalDays`] = 0;
        });
        base.issuesByPriority = priorities.reduce((acc, curr) => ({ ...acc, [curr]: [] }), {});
        monthlyStats[month] = base;
      }

      const priorityKey = monthlyStats[month].hasOwnProperty(p) ? p : 'Unspecified';
      const createDate = new Date(issue.fields.created);
      const days = (resDateObj.getTime() - createDate.getTime()) / (1000 * 3600 * 24);

      monthlyStats[month][priorityKey] += 1;
      monthlyStats[month][`${priorityKey}_totalDays`] += Math.max(0, days);
      monthlyStats[month].issuesByPriority[priorityKey].push(issue);
    });

    return Object.values(monthlyStats).sort((a: any, b: any) => a.month.localeCompare(b.month));
  }, [allIssues, resPriorityComp, resPriorityMetric, isInTefRange]);

  const resPriorityPieData = useMemo(() => {
    const filtered = allIssues.filter(i => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === 'Done';
      const matchesComp = resPriorityComp.length === 0 || i.fields.components?.some((c: any) => resPriorityComp.includes(c.name));
      const resDate = i.fields.resolutiondate || i.fields.updated;
      const inGlobalRange = isInTefRange(resDate);
      
      return isDone && matchesComp && inGlobalRange;
    });

    const aggregation: { [key: string]: { name: string; value: number; issues: JiraIssue[]; fill: string } } = {
       Blocker: { name: 'Blocker', value: 0, issues: [], fill: '#EF4444' },
       Critical: { name: 'Critical', value: 0, issues: [], fill: '#F87171' },
       Major: { name: 'Major', value: 0, issues: [], fill: '#EA580C' },
       High: { name: 'High', value: 0, issues: [], fill: '#F59E0B' },
       Medium: { name: 'Medium', value: 0, issues: [], fill: '#3B82F6' },
       Mid: { name: 'Mid', value: 0, issues: [], fill: '#60A5FA' },
       Minor: { name: 'Minor', value: 0, issues: [], fill: '#94A3B8' },
       Low: { name: 'Low', value: 0, issues: [], fill: '#CBD5E1' },
       Trivial: { name: 'Trivial', value: 0, issues: [], fill: '#E2E8F0' },
       Unspecified: { name: 'Unspecified', value: 0, issues: [], fill: '#64748B' }
    };

    filtered.forEach(issue => {
      const p = issue.fields.priority?.name || 'Unspecified';
      const key = aggregation.hasOwnProperty(p) ? p : 'Unspecified';
      aggregation[key].issues.push(issue);
      
      const createDate = new Date(issue.fields.created);
      const resDate = issue.fields.resolutiondate || issue.fields.updated;
      const days = (new Date(resDate).getTime() - createDate.getTime()) / (1000 * 3600 * 24);

      aggregation[key].value += 1;
    });

    return Object.values(aggregation).filter(d => d.value > 0);
  }, [allIssues, resPriorityComp, resPriorityMetric, isInTefRange]);

  const reproducibilityPieData = useMemo(() => {
    const stats: Record<string, { name: string; value: number; issues: JiraIssue[]; fill: string }> = {};
    const monthsSet = new Set<string>();
    const colors = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#6366F1', '#14B8A6'];

    allIssues.forEach(issue => {
      const dateStr = issue.fields.created;
      if (!dateStr || !isInTefRange(dateStr)) return;

      // Filter by specific project as requested
      const projectField = issue.fields.customfield_10900;
      const projectVal = (typeof projectField === 'object' && projectField !== null) 
        ? (projectField.value || projectField.name || projectField.id) 
        : projectField;
      if (projectVal !== "System Test IPBasis25") return;

      const dateObj = new Date(dateStr);
      const monthKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
      monthsSet.add(monthKey);

      const reproField = issue.fields.customfield_13303;
      const reproVal = (typeof reproField === 'object' && reproField !== null) 
        ? (reproField.value || reproField.name || reproField.id) 
        : (reproField || 'Unspecified');
      
      const key = String(reproVal || 'Unspecified');
      if (!stats[key]) {
        stats[key] = { 
          name: key, 
          value: 0, 
          issues: [], 
          fill: colors[Object.keys(stats).length % colors.length] 
        };
      }
      stats[key].value += 1;
      stats[key].issues.push(issue);
    });

    return {
      data: Object.values(stats).sort((a, b) => b.value - a.value),
      months: Array.from(monthsSet).sort()
    };
  }, [allIssues, isInTefRange]);

  const resIssueTypePieData = useMemo(() => {
    const filtered = allIssues.filter(i => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === 'Done';
      const matchesComp = resIssueTypeComp.length === 0 || i.fields.components?.some((c: any) => resIssueTypeComp.includes(c.name));
      const resDate = i.fields.resolutiondate || i.fields.updated;
      const inGlobalRange = isInTefRange(resDate);

      return isDone && matchesComp && inGlobalRange;
    });

    const aggregation: { [key: string]: { name: string; value: number; issues: JiraIssue[]; fill: string } } = {
       Bug: { name: 'Bug', value: 0, issues: [], fill: '#EF4444' },
       Story: { name: 'Story', value: 0, issues: [], fill: '#10B981' },
       Task: { name: 'Task', value: 0, issues: [], fill: '#3B82F6' },
       Support: { name: 'Support', value: 0, issues: [], fill: '#F59E0B' },
       Epic: { name: 'Epic', value: 0, issues: [], fill: '#8B5CF6' },
       'Sub-task': { name: 'Sub-task', value: 0, issues: [], fill: '#14B8A6' },
       Unspecified: { name: 'Unspecified', value: 0, issues: [], fill: '#94A3B8' }
    };

    filtered.forEach(issue => {
      const type = issue.fields.issuetype?.name || 'Unspecified';
      const key = aggregation.hasOwnProperty(type) ? type : 'Unspecified';
      aggregation[key].value += 1;
      aggregation[key].issues.push(issue);
    });

    return Object.values(aggregation).filter(d => d.value > 0);
  }, [allIssues, resIssueTypeComp, isInTefRange]);

  const unplannedByResolutionPieData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};
    
    unplannedIssues.forEach(issue => {
      const res = issue.fields.resolution?.name || 'Unresolved';
      rawAggregation[res] = (rawAggregation[res] || 0) + 1;
      if (!issuesMap[res]) issuesMap[res] = [];
      issuesMap[res].push(issue);
    });

    return Object.entries(rawAggregation).map(([name, value]) => ({
      name,
      value: value as number,
      issues: issuesMap[name],
      fill: name === 'Unresolved' ? '#94A3B8' : name === 'Fixed' || name === 'Resolved' ? '#10B981' : '#F59E0B'
    })).sort((a, b) => b.value - a.value);
  }, [unplannedIssues]);

  const unplannedByIssueTypePieData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};
    
    unplannedIssues.forEach(issue => {
      const type = issue.fields.issuetype?.name || 'Unspecified';
      rawAggregation[type] = (rawAggregation[type] || 0) + 1;
      if (!issuesMap[type]) issuesMap[type] = [];
      issuesMap[type].push(issue);
    });

    const colors: { [key: string]: string } = {
       Bug: '#EF4444',
       Story: '#10B981',
       Task: '#3B82F6',
       Support: '#F59E0B',
       Epic: '#8B5CF6',
       'Sub-task': '#14B8A6'
    };

    return Object.entries(rawAggregation).map(([name, value]) => ({
      name,
      value: value as number,
      issues: issuesMap[name],
      fill: (colors[name] || '#94A3B8') as string
    })).sort((a, b) => b.value - a.value);
  }, [unplannedIssues]);

  const globalUnplannedByResolutionData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};
    
    unplannedInfraIssues.forEach(issue => {
      if (!issue || !issue.fields) return;
      const res = issue.fields.resolution?.name || 'Unresolved';
      rawAggregation[res] = (rawAggregation[res] || 0) + 1;
      if (!issuesMap[res]) issuesMap[res] = [];
      issuesMap[res].push(issue);
    });

    return Object.entries(rawAggregation).map(([name, value]) => ({
      name,
      value: value as number,
      issues: issuesMap[name],
      fill: name === 'Unresolved' ? '#94A3B8' : name === 'Fixed' || name === 'Resolved' ? '#10B981' : '#F59E0B'
    })).sort((a, b) => b.value - a.value);
  }, [unplannedInfraIssues]);

  const globalUnplannedByIssueTypeData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};
    
    unplannedInfraIssues.forEach(issue => {
      if (!issue || !issue.fields) return;
      const type = issue.fields.issuetype?.name || 'Unspecified';
      rawAggregation[type] = (rawAggregation[type] || 0) + 1;
      if (!issuesMap[type]) issuesMap[type] = [];
      issuesMap[type].push(issue);
    });

    const colors: { [key: string]: string } = {
       Bug: '#EF4444',
       Story: '#10B981',
       Task: '#3B82F6',
       Support: '#F59E0B',
       Epic: '#8B5CF6',
       'Sub-task': '#14B8A6'
    };

    return Object.entries(rawAggregation).map(([name, value]) => ({
      name,
      value: value as number,
      issues: issuesMap[name],
      fill: (colors[name] || '#94A3B8') as string
    })).sort((a, b) => b.value - a.value);
  }, [unplannedInfraIssues]);

  const uniqueSprints = useMemo(() => {
    const sprintMap = new Map<number, Sprint>();
    allIssues.forEach(issue => {
      getSprints(issue).forEach(s => {
        sprintMap.set(s.id, s);
      });
    });
    return Array.from(sprintMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allIssues]);

  const baseExplorerIssues = useMemo(() => {
    return allIssues.filter(issue => {
      if (!issue || !issue.fields) return false;
      const issueSprints = getSprintNames(issue);
      const sprintMatch = selectedSprint === 'All' || issueSprints.some(s => s.toLowerCase() === selectedSprint.toLowerCase());
      const componentMatch = selectedExplorerComp === 'All' || 
        issue.fields.components?.some((c: any) => c.name === selectedExplorerComp);
      return sprintMatch && componentMatch;
    });
  }, [allIssues, selectedSprint, selectedExplorerComp]);

  const backlogCandidates = useMemo(() => {
    const candidates = allIssues.filter(issue => {
      if (!issue || !issue.fields) return false;
      const issueSprints = getSprintNames(issue);
      const isBacklog = issueSprints.length === 0;
      const matchesComp = selectedExplorerComp === 'All' || issue.fields.components?.some((c: any) => c.name === selectedExplorerComp);
      const isUnresolved = !issue.fields.resolution || issue.fields.resolution?.name === 'Unresolved';
      return isBacklog && matchesComp && isUnresolved;
    });

    // Helper to get priority weight
    const getPriorityWeight = (name: string) => {
      switch (name?.toLowerCase()) {
        case 'highest': return 5;
        case 'high': return 4;
        case 'medium': return 3;
        case 'low': return 2;
        case 'lowest': return 1;
        default: return 0;
      }
    };

    return candidates.sort((a, b) => {
      const pA = getPriorityWeight(a.fields.priority?.name || '');
      const pB = getPriorityWeight(b.fields.priority?.name || '');
      if (pA !== pB) return pB - pA;
      
      const tA = a.fields.issuetype?.name || '';
      const tB = b.fields.issuetype?.name || '';
      return tA.localeCompare(tB);
    });
  }, [allIssues, selectedExplorerComp]);

  const availableAssignees = useMemo(() => {
    const rawAssignees = allIssues
      .map(i => i.fields.assignee)
      .filter((a): a is any => !!a);
    
    // Use accountId, then name, then displayName as uniqueness key
    const uniqueMap = new Map();
    rawAssignees.forEach(a => {
      const id = a.accountId || a.name || a.displayName;
      if (id && !uniqueMap.has(id)) {
        uniqueMap.set(id, a);
      }
    });
    
    return Array.from(uniqueMap.values())
      .sort((a: any, b: any) => (a.displayName || '').localeCompare(b.displayName || ''));
  }, [allIssues]);

  const filteredExplorerIssues = useMemo(() => {
    const filtered = baseExplorerIssues.filter(issue => {
      const { key, summary, status, priority, assignee, estimate, isBlocked } = explorerColumnFilters;
      
      const keyMatch = !key || issue.key.toLowerCase().includes(key.toLowerCase());
      const summaryMatch = !summary || issue.fields.summary.toLowerCase().includes(summary.toLowerCase());
      const statusMatch = status.length === 0 || status.includes(issue.fields.status?.name || '');
      const priorityMatch = priority.length === 0 || priority.includes(issue.fields.priority?.name || '');
      const assigneeName = issue.fields.assignee?.displayName || 'Unassigned';
      const assigneeMatch = assignee.length === 0 || assignee.includes(assigneeName);
      
      const estValue = (issue.fields.customfield_10508 || issue.fields.customfield_10016 || issue.fields.customfield_10008 || issue.fields.customfield_10106 || '-').toString();
      const estimateMatch = estimate.length === 0 || estimate.includes(estValue);

      const feedback = issueFeedback[issue.id] || { notes: [], isBlocked: false };
      const isBlockedMatch = isBlocked === 'All' || (isBlocked === 'Blocked' ? feedback.isBlocked : !feedback.isBlocked);

      return keyMatch && summaryMatch && statusMatch && priorityMatch && assigneeMatch && estimateMatch && isBlockedMatch;
    });

    // ORDER BY issuetype DESC, key ASC, updated DESC
    return filtered.sort((a, b) => {
      // 1. issuetype DESC
      const typeA = a.fields.issuetype?.name || "";
      const typeB = b.fields.issuetype?.name || "";
      const typeCompare = typeB.localeCompare(typeA);
      if (typeCompare !== 0) return typeCompare;

      // 2. key ASC
      const keyA = a.key;
      const keyB = b.key;
      // Numeric sort for keys like TEF-1, TEF-2, TEF-10
      const keyCompare = keyA.localeCompare(keyB, undefined, { numeric: true, sensitivity: 'base' });
      if (keyCompare !== 0) return keyCompare;

      // 3. updated DESC
      const dateA = new Date(a.fields.updated).getTime();
      const dateB = new Date(b.fields.updated).getTime();
      return dateB - dateA;
    });
  }, [baseExplorerIssues, explorerColumnFilters, issueFeedback]);

  const explorerAchievementData = useMemo(() => {
    const achievedStatuses = ['Waiting for Customer Validation', 'Resolved', 'Closed', 'Rejected'];
    const issues = baseExplorerIssues;
    const achievedCount = issues.filter(i => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some(as => as.toLowerCase() === s);
    }).length;
    const remainingCount = issues.length - achievedCount;
    const percentage = issues.length > 0 ? Math.round((achievedCount / issues.length) * 100) : 0;
    
    return {
      data: [
        { name: 'Achieved', value: achievedCount, fill: '#10B981' },
        { name: 'Remaining', value: remainingCount, fill: '#F1F5F9' }
      ],
      percentage,
      total: issues.length,
      achieved: achievedCount
    };
  }, [baseExplorerIssues]);

  const stuckTickets = useMemo(() => {
    const THRESHOLD_DAYS = 7;
    const now = new Date();

    return baseExplorerIssues.filter(issue => {
      // 1. Check updated date
      const updatedDate = new Date(issue.fields.updated);
      const daysSinceUpdate = (now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceUpdate < THRESHOLD_DAYS) return false;

      // 2. Check comments
      const hasComments = (issue.fields.comment?.total || 0) > 0;
      if (hasComments) return false;

      // 3. Check status changes in histories
      const histories = issue.changelog?.histories || [];
      const hasStatusChangeRecently = histories.some(h => {
        const historyDate = new Date(h.created);
        const daysSinceHistory = (now.getTime() - historyDate.getTime()) / (1000 * 60 * 60 * 24);
        const isStatusChange = h.items.some(item => item.field === 'status');
        return daysSinceHistory < THRESHOLD_DAYS && isStatusChange;
      });
      if (hasStatusChangeRecently) return false;

      // Don't flag 'Done' tickets as stuck
      if (issue.fields.status?.statusCategory?.name === 'Done') return false;

      return true;
    }).map(issue => {
      const updatedDate = new Date(issue.fields.updated);
      const daysIdle = Math.floor((now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24));
      
      const statusChanges = (issue.changelog?.histories || [])
        .filter(h => h.items.some(item => item.field === 'status'))
        .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());
      
      const lastStatusChange = statusChanges.length > 0 ? new Date(statusChanges[0].created) : null;
      const daysSinceStatusChange = lastStatusChange ? Math.floor((now.getTime() - lastStatusChange.getTime()) / (1000 * 60 * 60 * 24)) : daysIdle;

      return {
        issue,
        daysIdle: Math.max(daysIdle, daysSinceStatusChange),
        lastUpdate: issue.fields.updated
      };
    }).sort((a, b) => b.daysIdle - a.daysIdle);
  }, [baseExplorerIssues]);

  const Q2_LABELS = [
    'Sim_Q2_S1', 'Sim_Q2_S2', 'Sim_Q2_S3', 'Sim_Q2_S4', 'Sim_Q2_S5',
    'RC_Q2_S1', 'RC_Q2_S2', 'RC_Q2_S3', 'RC_Q2_S4', 'RC_Q2_S5'
  ];

  const q2AchievementData = useMemo(() => {
    const achievedStatuses = ['Waiting for Customer Validation', 'Resolved', 'Closed', 'Rejected'];
    const q2Issues = allIssues.filter(i => {
      if (!i || !i.fields) return false;
      const labels = i.fields.labels || [];
      return Q2_LABELS.some(l => labels.includes(l));
    });
    
    if (q2Issues.length === 0) return null;

    const achievedIssues = q2Issues.filter(i => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some(as => as.toLowerCase() === s);
    });
    
    const remainingIssues = q2Issues.filter(i => !achievedIssues.includes(i));
    const percentage = Math.round((achievedIssues.length / q2Issues.length) * 100);

    return {
      total: q2Issues.length,
      achieved: achievedIssues.length,
      remaining: remainingIssues.length,
      achievedIssues,
      remainingIssues,
      percentage,
      issues: q2Issues,
      chartData: [
        { name: 'Achieved', value: achievedIssues.length, fill: '#10B981' },
        { name: 'Remaining', value: remainingIssues.length, fill: '#64748B' }
      ]
    };
  }, [allIssues, Q2_LABELS]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text(`Weekly Jira Health Report - Project ${selectedProject.label}`, 10, 10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 10, 20);
    
    const tableData = allIssues.map(i => [
      i.key, 
      i.fields.summary.substring(0, 40), 
      i.fields.priority.name, 
      i.fields.status.name,
      i.fields.assignee?.displayName || 'Unassigned'
    ]);

    autoTable(doc, {
      head: [['Key', 'Summary', 'Priority', 'Status', 'Assignee']],
      body: tableData,
      startY: 30
    });

    doc.save("Jira_Health_Report.pdf");
  };

  if (!config) {
    return <SetupView onFinish={setConfig} />;
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-[#0F172A] z-[1000] flex flex-col items-center justify-center gap-8">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative"
        >
          <div className="w-24 h-24 border-4 border-white/5 border-t-blue-500 rounded-full animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center">
            <Shield className="w-8 h-8 text-blue-500 animate-pulse" fill="currentColor" fillOpacity={0.2} />
          </div>
        </motion.div>
        <div className="flex flex-col items-center gap-3 text-center px-6">
          <motion.h2 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-2xl font-black text-white tracking-tight"
          >
            Collecting Data of {selectedProject.label}
          </motion.h2>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-slate-400 font-medium text-lg"
          >
            Please wait...
          </motion.p>
          <div className="mt-4 flex gap-1">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                className="w-2 h-2 bg-blue-500 rounded-full"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#F8FAFC] text-slate-800 font-sans overflow-hidden transition-colors duration-300">
      {/* Sidebar */}
      <motion.aside 
        initial={false}
        animate={{ width: isSidebarOpen ? 256 : 80 }}
        className="bg-[#1E293B] flex flex-col z-50 overflow-hidden"
      >
        <div className="p-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-blue-400 rounded-xl flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20 border border-blue-400/30">
            <Shield className="text-white w-6 h-6" fill="currentColor" fillOpacity={0.2} />
          </div>
          <AnimatePresence>
            {isSidebarOpen && (
              <motion.h1 
                initial={{ opacity: 0, x: -10 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -10 }}
                className="font-bold text-lg text-white whitespace-nowrap tracking-tight"
              >
                INFRA <span className="text-blue-400">FlowGuard</span>
              </motion.h1>
            )}
          </AnimatePresence>
        </div>

        <div className="px-4 py-2 mb-2">
          <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] block mb-2 px-2">Project Selection</label>
          <div className="space-y-1">
            {PROJECTS.map((project) => (
              <button
                key={project.key}
                onClick={() => setSelectedProjectKey(project.key)}
                className={cn(
                  "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all",
                  selectedProjectKey === project.key 
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20" 
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                )}
              >
                <div className={cn(
                  "w-2 h-2 rounded-full",
                  selectedProjectKey === project.key ? "bg-white" : "bg-slate-600"
                )} />
                <span className="text-xs font-bold uppercase tracking-widest">
                  {isSidebarOpen ? project.label : project.key.substring(0, 1)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <nav className="flex-1 px-4 py-2 space-y-1">
          <SidebarItem active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={LayoutDashboard} label="Dashboard" expanded={isSidebarOpen} />
          
          {config?.role === 'admin' && (
            <>
              <SidebarItem active={view === 'carryover'} onClick={() => setView('carryover')} icon={RefreshCw} label="Carry-over Analysis" expanded={isSidebarOpen} />
              <SidebarItem active={view === 'backlog'} onClick={() => setView('backlog')} icon={AlertOctagon} label="Critical Backlog" expanded={isSidebarOpen} />
            </>
          )}

          <SidebarItem active={view === 'tef_metrics'} onClick={() => setView('tef_metrics')} icon={BarChartIcon} label={`${selectedProject.label} Metrics`} expanded={isSidebarOpen} />
          <SidebarItem active={view === 'pi_planning'} onClick={() => setView('pi_planning')} icon={BrainCircuit} label="PI Planning Metrics" expanded={isSidebarOpen} />
          
          {config?.role === 'admin' && (
            <>
              <SidebarItem active={view === 'sprint_explorer'} onClick={() => setView('sprint_explorer')} icon={Layers} label="Sprint Explorer" expanded={isSidebarOpen} />
              <SidebarItem active={view === 'sprint_planning'} onClick={() => setView('sprint_planning')} icon={Calendar} label="Sprint Planning" expanded={isSidebarOpen} />
            </>
          )}
        </nav>

        <div className="p-4 border-t border-slate-700">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-green-400"></div>
            <span className="text-[10px] text-slate-400 font-mono uppercase">{selectedProject.key} CONNECTED</span>
          </div>
          <button 
            onClick={() => setView('settings')}
            className="block text-xs text-slate-400 hover:text-white transition-colors"
          >
            Settings & Connection
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b flex items-center justify-between px-8 shrink-0">
          <div className="flex items-center gap-3">
            {view === 'dashboard' && <LayoutDashboard size={20} className="text-blue-600" />}
            {view === 'carryover' && <RefreshCw size={20} className="text-blue-600" />}
            {view === 'backlog' && <AlertOctagon size={20} className="text-blue-600" />}
            {view === 'estimation' && <HelpCircle size={20} className="text-blue-600" />}
            {view === 'old' && <Clock size={20} className="text-blue-600" />}
            {view === 'tef_metrics' && <BarChartIcon size={20} className="text-blue-600" />}
            {view === 'pi_planning' && <BrainCircuit size={20} className="text-blue-600" />}
            {view === 'sprint_explorer' && <Layers size={20} className="text-blue-600" />}
            {view === 'sprint_planning' && <Calendar size={20} className="text-blue-600" />}
            {view === 'settings' && <Settings size={20} className="text-blue-600" />}
            <h2 id="view-title" className="text-lg font-bold text-slate-800 capitalize tracking-tight">
              {view === 'tef_metrics' ? `${selectedProject.label} Metrics` : 
               view === 'pi_planning' ? 'PI Planning Metrics' : 
               view === 'sprint_explorer' ? 'Sprint Explorer' : 
               view === 'backlog' ? 'Critical Backlog' : 
               view === 'carryover' ? 'Carry-over Analysis' :
               view === 'dashboard' ? 'Dashboard' :
               view === 'sprint_planning' ? 'Sprint Planning' :
               view === 'settings' ? 'Connection Settings' :
               view === 'old' ? 'Old ticket' : view.replace('_', ' ')}
            </h2>
          </div>
          <div className="flex items-center gap-3">
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
          <section className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {stickyMetric && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mb-8 p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                <div className="flex justify-between items-center mb-6">
                   <div className="flex items-center gap-4">
                     <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-400">
                        {stickyMetric.type.includes('No Regression') ? <ArrowDown size={24} /> : 
                         stickyMetric.type.includes('Rejected') ? <XCircle size={24} /> : 
                         stickyMetric.type.includes('Regression') ? <AlertOctagon size={24} /> : 
                         stickyMetric.type.includes('Unplanned') ? <AlertTriangle size={24} /> :
                         <Layers size={24} />}
                     </div>
                     <div>
                       <h3 className="text-white font-black text-xl tracking-tight">{stickyMetric.type} Analysis</h3>
                       <p className="text-slate-400 text-xs font-mono uppercase tracking-widest">{stickyMetric.month} • {stickyMetric.issues?.length || 0} Tickets</p>
                     </div>
                   </div>
                   <button 
                     onClick={() => setStickyMetric(null)}
                     className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-all"
                   >
                     <CloseIcon size={20} />
                   </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 max-h-[400px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-700">
                   {stickyMetric.issues?.filter(i => i && i.fields).map(issue => (
                     <div key={issue.id} className="bg-slate-800/50 border border-slate-700/50 p-4 rounded-xl hover:border-blue-500/50 transition-all group">
                        <div className="flex justify-between items-start mb-2">
                          <a 
                            href={config ? getJiraLink(config.url, issue.key) : '#'} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="text-xs font-mono font-black text-blue-400 hover:underline"
                          >
                            {issue.key}
                          </a>
                          <span className="text-[9px] bg-slate-900 text-slate-500 px-1.5 py-0.5 rounded border border-slate-700">
                            {issue.fields.priority?.name || 'N/A'}
                          </span>
                        </div>
                        <p className="text-slate-200 text-xs font-medium leading-relaxed line-clamp-2">
                          {issue.fields.summary}
                        </p>
                     </div>
                   ))}
                </div>
              </motion.div>
            )}
            {view === 'dashboard' && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <StatCard 
                    title="Carry-over Rate" 
                    value={`${Math.round((carryOverData.length / (allIssues.length || 1)) * 100)}%`} 
                    icon={RefreshCw} 
                    color="bg-orange-400" 
                    trend="↑ 4.1%" 
                    trendColor="text-red-500" 
                    onClick={() => setView('carryover')}
                    progress={Math.min(100, Math.round((carryOverData.length / (allIssues.length || 1)) * 100))}
                  />
                  <StatCard 
                    title="Blockers (Backlog)" 
                    value={criticalBacklog.length} 
                    icon={AlertOctagon} 
                    color="bg-red-500" 
                    trend="Critical" 
                    trendColor="text-red-500" 
                    onClick={() => setView('backlog')}
                    progress={Math.min(100, (criticalBacklog.length / (allIssues.length || 1)) * 100 * 5)}
                  />
                  <StatCard 
                    title="Unestimated" 
                    value={missingEstimation.length} 
                    icon={HelpCircle} 
                    color="bg-blue-500" 
                    trend="Tickets" 
                    trendColor="text-slate-400" 
                    onClick={() => setView('estimation')}
                    progress={Math.round((missingEstimation.length / (allIssues.length || 1)) * 100)}
                  />
                  <StatCard 
                    title="90d+ Old Tickets" 
                    value={oldTickets.filter(i => (Date.now() - new Date(i.fields.created).getTime()) / (1000 * 3600 * 24) > 90).length} 
                    icon={Clock} 
                    color="bg-red-700" 
                    trend="DANGER" 
                    trendColor="text-red-600 font-bold" 
                    onClick={() => setView('old')}
                    progress={Math.min(100, (oldTickets.filter(i => (Date.now() - new Date(i.fields.created).getTime()) / (1000 * 3600 * 24) > 90).length / (allIssues.length || 1)) * 100 * 2)}
                  />
                  <Card className="bg-slate-100 border-dashed border-slate-300 p-4">
                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-2">Project Context</p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]"><span className="text-slate-400">Key:</span> <span className="font-mono font-bold">{selectedProject.key}</span></div>
                      <div className="flex justify-between text-[11px]"><span className="text-slate-400">Context:</span> <span className="font-mono text-[9px] font-bold truncate">{selectedProject.context}</span></div>
                    </div>
                  </Card>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <StatCard 
                    title={`No Regression tickets ${selectedProject.label}`} 
                    value={noRegressionIssues.length} 
                    icon={ArrowDown} 
                    color="bg-emerald-500" 
                    onClick={() => setView('tef_metrics')}
                  />
                  <StatCard 
                    title={`Rejected tickets ${selectedProject.label}`} 
                    value={rejectedIssues.length} 
                    icon={XCircle} 
                    color="bg-zinc-500" 
                    onClick={() => setView('tef_metrics')}
                  />
                  <StatCard 
                    title={`Unplanned tickets ${selectedProject.label}`} 
                    value={unplannedIssues.length} 
                    icon={BrainCircuit} 
                    color="bg-purple-500" 
                    onClick={() => setView('tef_metrics')}
                  />
                  <StatCard 
                    title="Potential Regressions" 
                    value={potentialRegressions.length} 
                    icon={AlertTriangle} 
                    color="bg-orange-500" 
                    onClick={() => setView('tef_metrics')}
                  />
                  <StatCard 
                    title={`Confirmed Regression ${selectedProject.label}`} 
                    value={confirmedRegressions.length} 
                    icon={AlertOctagon} 
                    color="bg-red-600" 
                    onClick={() => setView('tef_metrics')}
                  />
                </div>


                <div className="grid grid-cols-12 gap-6 min-h-0">
                  <Card title="Active Carry-over Analysis" className="col-span-8 flex flex-col min-h-0">
                    <div className="overflow-x-auto flex-1 h-[400px]">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-slate-50 border-b">
                          <tr className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
                            <th className="px-4 py-3">Ticket</th>
                            <th className="px-4 py-3">Summary</th>
                            <th className="px-4 py-3 text-center">Risk</th>
                            <th className="px-4 py-3">Sprint Path</th>
                            <th className="px-4 py-3 text-right">Transfers</th>
                          </tr>
                        </thead>
                        <tbody className="text-sm divide-y divide-slate-100">
                          {carryOverData.slice(0, 10).map((co) => (
                            <tr 
                              key={co.issue.id} 
                              className="hover:bg-slate-50 transition-colors cursor-pointer"
                              onClick={() => setView('carryover')}
                            >
                              <td className="px-4 py-3 font-mono text-sm text-blue-600 font-bold" onClick={(e) => e.stopPropagation()}>
                                <a href={getJiraLink(config.url, co.issue.key)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                  {co.issue.key}
                                </a>
                              </td>
                              <td className="px-4 py-3 truncate max-w-[200px]">{co.issue.fields.summary}</td>
                              <td className="px-4 py-3 text-center">
                                <span className={cn(
                                  "w-2.5 h-2.5 inline-block rounded-full",
                                  co.risk === 'red' ? "bg-red-500 shadow-[0_0_5px_rgba(239,68,68,0.5)]" :
                                  co.risk === 'orange' ? "bg-orange-400" : "bg-green-500"
                                )}></span>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500">{co.history.join(' → ')}</td>
                              <td className="px-4 py-3 text-right font-bold">{co.transfers}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>

                  <div className="col-span-4 flex flex-col gap-6">
                    <Card 
                      title="Estimation Health" 
                      className="flex-1 cursor-pointer hover:border-blue-400 transition-colors"
                      onClick={() => setView('estimation')}
                    >
                      <div className="flex items-center gap-6 mb-6">
                        <div className="relative w-24 h-24 rounded-full border-[10px] border-blue-500 flex items-center justify-center">
                          <div className="absolute inset-0 border-[10px] border-slate-100 rounded-full opacity-100" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' }}></div>
                          <span className="text-sm font-bold text-slate-800">{Math.round(((allIssues.length - missingEstimation.length) / (allIssues.length || 1)) * 100)}%</span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                            <span className="text-[11px] text-slate-600 font-medium">Estimated ({allIssues.length - missingEstimation.length})</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-slate-200"></div>
                            <span className="text-[11px] text-slate-600 font-medium">Missing ({missingEstimation.length})</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-3 tracking-widest">Velocity Risk Score</h4>
                        <div className="flex justify-between items-end h-16 gap-1">
                          <div className="flex-1 bg-slate-100 h-6 rounded-t"></div>
                          <div className="flex-1 bg-slate-100 h-8 rounded-t"></div>
                          <div className="flex-1 bg-blue-300 h-4 rounded-t"></div>
                          <div className="flex-1 bg-blue-500 h-14 rounded-t"></div>
                          <div className="flex-1 bg-blue-700 h-16 rounded-t"></div>
                          <div className="flex-1 bg-blue-900 h-10 rounded-t"></div>
                          <div className="flex-1 bg-slate-100 h-5 rounded-t"></div>
                        </div>
                        <div className="flex justify-between mt-2 text-[10px] text-slate-400 font-mono">
                          <span>RC18</span>
                          <span>RC20</span>
                          <span>RC21</span>
                        </div>
                      </div>
                    </Card>
                  </div>
                </div>
              </>
            )}

          {view === 'carryover' && (
            <div className="space-y-6">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Global Component Filter</span>
                <ComponentFilter value={analysisCompFilter} onChange={setAnalysisCompFilter} />
              </div>
              <Card title="Intelligent Carry-Over Tracking">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 uppercase text-[10px] font-bold tracking-widest">
                      <th className="pb-4 pt-2 px-2">Ticket</th>
                      <th className="pb-4 pt-2 px-2">Principal Summary</th>
                      <th className="pb-4 pt-2 px-2">Status</th>
                      <th className="pb-4 pt-2 px-2">Path Evolution</th>
                      <th className="pb-4 pt-2 px-2">Transfers</th>
                      <th className="pb-4 pt-2 px-2 text-right">Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {carryOverData.map((co) => (
                      <tr key={co.issue.id} className="border-b border-zinc-100 dark:border-zinc-800 group hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
                        <td className="py-4 px-2 font-mono text-sm text-blue-500 font-bold">
                          <a href={getJiraLink(config.url, co.issue.key)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                            {co.issue.key}
                          </a>
                        </td>
                        <td className="py-4 px-2 text-sm max-w-[300px] truncate">{co.issue.fields.summary}</td>
                        <td className="py-4 px-2">
                          <span className="px-2 py-1 bg-zinc-200 dark:bg-zinc-800 rounded text-[10px] font-bold uppercase tracking-wider">
                            {co.issue.fields.status.name}
                          </span>
                        </td>
                        <td className="py-4 px-2">
                           <div className="flex items-center gap-1 overflow-hidden max-w-[200px]">
                              {co.history.map((s, idx) => (
                                <React.Fragment key={idx}>
                                  <span className="text-[10px] text-zinc-500 whitespace-nowrap bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700">
                                    {s.split(' ').pop()}
                                  </span>
                                  {idx < co.history.length - 1 && <ChevronRight size={12} className="text-zinc-600" />}
                                </React.Fragment>
                              ))}
                           </div>
                        </td>
                        <td className="py-4 px-2 text-sm font-bold">{co.transfers}</td>
                        <td className="py-4 px-2 text-right">
                          <div className={cn(
                            "w-3 h-3 rounded-full inline-block shadow-sm",
                            co.risk === 'red' ? 'bg-rose-500 shadow-rose-500/50' : 
                            co.risk === 'orange' ? 'bg-amber-500 shadow-amber-500/50' : 'bg-emerald-500 shadow-emerald-500/50'
                          )} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {view === 'backlog' && (
            <div className="space-y-6">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Global Component Filter</span>
                <ComponentFilter value={analysisCompFilter} onChange={setAnalysisCompFilter} />
              </div>
              <Card title="Critical & Blocker Backlog Monitor">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {criticalBacklog.map(issue => {
                  const age = Math.floor((Date.now() - new Date(issue.fields.created).getTime()) / (1000 * 60 * 60 * 24));
                  return (
                    <div key={issue.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <div className="flex justify-between items-start mb-3">
                        <a 
                          href={getJiraLink(config.url, issue.key)} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="text-xs font-mono font-bold text-red-500 hover:underline"
                        >
                          {issue.key}
                        </a>
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                          issue.fields.priority.name === 'Blocker' ? "bg-red-500 text-white" : "bg-orange-500 text-white"
                        )}>
                          {issue.fields.priority.name}
                        </span>
                      </div>
                      <p className="text-sm font-medium mb-4 line-clamp-2">{issue.fields.summary}</p>
                      <div className="flex justify-between items-center text-xs text-slate-500">
                        <span>{issue.fields.assignee?.displayName || 'Unassigned'}</span>
                        <span className={cn(
                          "font-bold",
                          age > 30 ? "text-red-500" : age > 15 ? "text-orange-500" : ""
                        )}>{age} days in backlog</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        )}

          {view === 'estimation' && (
            <div className="space-y-6">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Global Component Filter</span>
                <ComponentFilter value={analysisCompFilter} onChange={setAnalysisCompFilter} />
              </div>
              <Card title="Missing Estimation Analysis">
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-8">
                <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl">
                  <p className="text-[10px] text-slate-400 mb-1 uppercase font-bold tracking-wider">Missing Estimates</p>
                  <p className="text-2xl font-bold">{missingEstimation.length}</p>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl">
                  <p className="text-[10px] text-slate-400 mb-1 uppercase font-bold tracking-wider">Coverage Rate</p>
                  <p className="text-2xl font-bold">{Math.round(((allIssues.length - missingEstimation.length) / (allIssues.length || 1)) * 100)}%</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase font-bold tracking-widest">
                       <th className="p-2">Key</th>
                       <th className="p-2">Summary</th>
                       <th className="p-2">Priority</th>
                       <th className="p-2">Assignee</th>
                       <th className="p-2">Sprint</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {missingEstimation.map(issue => (
                      <tr key={issue.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-2 font-mono text-sm text-blue-600 font-bold">
                          <a href={getJiraLink(config.url, issue.key)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                            {issue.key}
                          </a>
                        </td>
                        <td className="p-2 text-sm text-slate-700">{issue.fields.summary}</td>
                        <td className="p-2">
                           <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                             {issue.fields.priority.name}
                           </span>
                        </td>
                        <td className="p-2 text-sm text-slate-600">{issue.fields.assignee?.displayName || 'Unassigned'}</td>
                        <td className="p-2 text-xs text-slate-400 italic">
                          {issue.fields.sprint?.[0]?.name || 'Backlog'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {view === 'old' && (
            <div className="space-y-6">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Global Component Filter</span>
                <ComponentFilter value={analysisCompFilter} onChange={setAnalysisCompFilter} />
              </div>
              <Card title="Stale Tickets Archive (>30 Days)">
               <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                       <th className="p-2">Key</th>
                       <th className="p-2">Summary</th>
                       <th className="p-2">Priority</th>
                       <th className="p-2">Age (Days)</th>
                       <th className="p-2 text-right">Risk Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {oldTickets.sort((a, b) => new Date(a.fields.created).getTime() - new Date(b.fields.created).getTime()).map(issue => {
                       const age = Math.floor((Date.now() - new Date(issue.fields.created).getTime()) / (1000 * 60 * 60 * 24));
                       const riskColor = age > 90 ? 'text-red-700 font-extrabold' : age > 60 ? 'text-red-500' : 'text-orange-500';
                       return (
                         <tr key={issue.id} className="hover:bg-slate-50 transition-colors">
                           <td className="p-2 font-mono text-sm text-blue-600 font-bold">
                             <a href={getJiraLink(config.url, issue.key)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                               {issue.key}
                             </a>
                           </td>
                           <td className="p-2 text-sm text-slate-700">{issue.fields.summary}</td>
                           <td className="p-2">
                              <span className="text-[10px] font-bold uppercase px-2 py-1 rounded bg-slate-100/80 border border-slate-200 text-slate-600">
                                {issue.fields.priority.name}
                              </span>
                           </td>
                           <td className="p-2 text-sm font-bold">{age}</td>
                           <td className="p-2 text-right">
                              <span className={cn("text-[10px] font-bold tracking-tight uppercase px-2 py-0.5 rounded", age > 90 ? "bg-red-100 text-red-700" : age > 60 ? "bg-orange-50 text-orange-600" : "bg-slate-100 text-slate-500")}>
                                {age > 90 ? 'CRITICAL STALE' : age > 60 ? 'HIGH RISK' : 'STALE'}
                              </span>
                           </td>
                         </tr>
                       )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
        
        {view === 'tef_metrics' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-6 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                    <Calendar size={20} />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Global Month</span>
                    <select 
                      value={tefGlobalMonth} 
                      onChange={(e) => setTefGlobalMonth(e.target.value)}
                      className="bg-transparent border-none text-[11px] font-bold uppercase p-0 outline-none focus:ring-0 cursor-pointer text-slate-700"
                    >
                      <option value="All">All Time</option>
                      {/* Using unique months from allIssues instead of derived resolvedByPriorityData to ensure all months are available */}
                      {Array.from(new Set(allIssues.map(i => {
                        const resDate = i.fields.resolutiondate || (i.fields.status?.statusCategory?.name === 'Done' ? i.fields.updated : null);
                        const d = new Date(resDate || i.fields.updated);
                        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                      }))).sort().reverse().map(month => (
                        <option key={month} value={month}>{month}</option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <div className="h-10 w-px bg-slate-100 hidden sm:block"></div>
                
                <div className="flex items-center gap-3">
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Start Date</span>
                    <input 
                      type="date" 
                      value={tefStartDate} 
                      onChange={(e) => setTefStartDate(e.target.value)}
                      className="bg-slate-50 border border-slate-200 text-[11px] font-bold p-1 rounded-lg outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">End Date</span>
                    <input 
                      type="date" 
                      value={tefEndDate} 
                      onChange={(e) => setTefEndDate(e.target.value)}
                      className="bg-slate-50 border border-slate-200 text-[11px] font-bold p-1 rounded-lg outline-none focus:ring-1 focus:ring-blue-500 text-slate-700"
                    />
                  </div>
                </div>

                <div className="ml-auto flex items-center gap-4">
                   {(tefStartDate || tefEndDate || tefGlobalMonth !== 'All') && (
                     <button 
                       onClick={() => { setTefStartDate(''); setTefEndDate(''); setTefGlobalMonth('All'); }}
                       className="text-[10px] font-black text-blue-600 hover:text-blue-700 uppercase tracking-widest py-2 px-3 rounded-lg hover:bg-blue-50 transition-all flex items-center gap-2"
                     >
                       <RefreshCw size={12} /> Reset Timeline
                     </button>
                   )}
                   <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-100 px-3 py-1.5 rounded-full border border-slate-200">
                     {tefFilteredIssues.length} Matches in Timeline
                   </div>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-7 gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm transition-all items-end">
                <MultiSelectFilter 
                  label="No Regression Filter" 
                  options={TEF_COMPONENTS} 
                  selected={noRegComp} 
                  onChange={setNoRegComp} 
                />
                <MultiSelectFilter 
                  label="Rejected Filter" 
                  options={TEF_COMPONENTS} 
                  selected={rejComp} 
                  onChange={setRejComp} 
                />
                <MultiSelectFilter 
                  label="Confirmed Filter" 
                  options={TEF_COMPONENTS} 
                  selected={confRegComp} 
                  onChange={setConfRegComp} 
                />
                <MultiSelectFilter 
                  label="Potential Filter" 
                  options={TEF_COMPONENTS} 
                  selected={potRegComp} 
                  onChange={setPotRegComp} 
                />
                <MultiSelectFilter 
                  label="Res vs Created Filter" 
                  options={TEF_COMPONENTS} 
                  selected={resCreatedComp} 
                  onChange={setResCreatedComp} 
                />
                <MultiSelectFilter 
                  label="Res by Priority Filter" 
                  options={TEF_COMPONENTS} 
                  selected={resPriorityComp} 
                  onChange={setResPriorityComp} 
                />
                <MultiSelectFilter 
                  label="Res by Issue Types Filter" 
                  options={TEF_COMPONENTS} 
                  selected={resIssueTypeComp} 
                  onChange={setResIssueTypeComp} 
                />
              </div>
              
              <Card title={`${selectedProject.label} Strategic Metrics Performance`}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                   <div>
                     <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                       <ArrowDown size={16} className="text-emerald-500" /> No Regression Tickets (Monthly)
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart 
                          data={noRegressionBreakdown}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip content={<CustomMetricTooltip config={config} />} />
                          <Bar 
                            dataKey="count" 
                            fill="#10B981" 
                            radius={[4, 4, 0, 0]} 
                            className="cursor-pointer"
                            onClick={(data) => {
                              if (data && data.issues) {
                                setStickyMetric({ ...data, type: 'No Regression' });
                              }
                            }}
                          />
                        </BarChart>
                     </ResponsiveContainer>
                   </div>
                   <div>
                     <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                       <XCircle size={16} className="text-zinc-500" /> Rejected Tickets (Monthly)
                     </h4>
                     <ResponsiveContainer width="100%" height={250}>
                       <BarChart 
                        data={rejectedBreakdown}
                       >
                         <CartesianGrid strokeDasharray="3 3" vertical={false} />
                         <XAxis dataKey="month" fontSize={10} />
                         <YAxis fontSize={10} />
                         <Tooltip content={<CustomMetricTooltip config={config} />} />
                         <Bar 
                           dataKey="count" 
                           fill="#71717A" 
                           radius={[4, 4, 0, 0]} 
                           className="cursor-pointer"
                           onClick={(data: any) => {
                             if (data && data.issues) {
                               setStickyMetric({ ...data, type: 'Rejected' });
                             }
                           }}
                         />
                       </BarChart>
                     </ResponsiveContainer>
                   </div>
                   <div>
                     <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                       <AlertOctagon size={16} className="text-red-500" /> Confirmed Regression (Monthly)
                     </h4>
                     <ResponsiveContainer width="100%" height={250}>
                        <AreaChart 
                          data={confirmedBreakdown}
                          onClick={(data: any) => {
                            const index = data?.activeTooltipIndex;
                            const payload = data?.activePayload?.[0]?.payload;
                            
                            if (index !== undefined && index >= 0) {
                              const item = confirmedBreakdown[index];
                              if (item) setStickyMetric({ ...item, type: 'Confirmed Regression' });
                            } else if (payload && payload.issues) {
                               setStickyMetric({ ...payload, type: 'Confirmed Regression' });
                            }
                          }}
                        >
                          <defs>
                            <linearGradient id="colorReg" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#DC2626" stopOpacity={0.8}/>
                              <stop offset="95%" stopColor="#DC2626" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <Tooltip content={<CustomMetricTooltip config={config} />} />
                          <Area 
                            type="monotone" 
                            dataKey="count" 
                            stroke="#DC2626" 
                            fillOpacity={1} 
                            fill="url(#colorReg)" 
                            className="cursor-pointer"
                          />
                        </AreaChart>
                     </ResponsiveContainer>
                   </div>
                   <div>
                     <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                       <HelpCircle size={16} className="text-orange-500" /> Potential Regression (Monthly)
                     </h4>
                     <ResponsiveContainer width="100%" height={250}>
                        <AreaChart 
                          data={potentialBreakdown}
                          onClick={(data: any) => {
                            const index = data?.activeTooltipIndex;
                            const payload = data?.activePayload?.[0]?.payload;
                            
                            if (index !== undefined && index >= 0) {
                              const item = potentialBreakdown[index];
                              if (item) setStickyMetric({ ...item, type: 'Potential Regression' });
                            } else if (payload && payload.issues) {
                               setStickyMetric({ ...payload, type: 'Potential Regression' });
                            }
                          }}
                        >
                          <defs>
                            <linearGradient id="colorPot" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.8}/>
                              <stop offset="95%" stopColor="#F59E0B" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <Tooltip content={<CustomMetricTooltip config={config} />} />
                          <Area 
                            type="monotone" 
                            dataKey="count" 
                            stroke="#F59E0B" 
                            fillOpacity={1} 
                            fill="url(#colorPot)" 
                            className="cursor-pointer"
                          />
                        </AreaChart>
                     </ResponsiveContainer>
                   </div>
                    <div className="bg-slate-50/50 p-6 rounded-2xl border border-slate-100 shadow-inner">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2">
                          <Shield size={16} className="text-blue-600" /> Reproducibility (All Tickets) Distribution
                        </h4>
                        <div className="text-[10px] font-bold text-slate-400 bg-white px-3 py-1 rounded-full border border-slate-100">
                          {tefGlobalMonth === 'All' ? 'Full Range' : tefGlobalMonth}
                        </div>
                      </div>
                      
                      <div className="h-[350px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={reproducibilityPieData.data}
                              cx="50%"
                              cy="45%"
                              innerRadius={70}
                              outerRadius={105}
                              paddingAngle={5}
                              dataKey="value"
                              nameKey="name"
                              label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                              className="cursor-pointer outline-none"
                              onClick={(data: any) => {
                                if (data && data.issues) {
                                  setStickyMetric({ 
                                    month: tefGlobalMonth === 'All' ? 'Range' : tefGlobalMonth, 
                                    issues: data.issues, 
                                    type: `Reproducibility: ${data.name}` 
                                  });
                                }
                              }}
                            >
                              {reproducibilityPieData.data.map((entry, index) => (
                                <Cell 
                                  key={`cell-repro-${index}`} 
                                  fill={entry.fill} 
                                  strokeWidth={0}
                                  className="transition-all duration-300 hover:opacity-80"
                                />
                              ))}
                            </Pie>
                            <Tooltip content={(props: any) => {
                              if (props.active && props.payload && props.payload.length) {
                                const data = props.payload[0].payload;
                                return (
                                  <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200 min-w-[180px]">
                                    <div className="flex justify-between items-center mb-2 gap-4">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-tight">{data.name}</p>
                                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse shrink-0" />
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-sm font-black text-white">{data.value} Tickets</span>
                                      <span className="text-[10px] text-slate-400 font-medium">({((data.value / reproducibilityPieData.data.reduce((acc, curr) => acc + curr.value, 0)) * 100).toFixed(1)}%)</span>
                                    </div>
                                    <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-blue-400 font-bold italic">
                                      Click slice to explore tickets
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }} />
                            <Legend 
                              wrapperStyle={{ fontSize: '10px', paddingTop: '20px' }} 
                              verticalAlign="bottom"
                              iconType="circle"
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                        <LineChartIcon size={16} className="text-blue-500" /> Resolved vs Created Tickets
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <LineChart data={resolvedVsCreatedData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                          <Line type="monotone" dataKey="created" stroke="#3B82F6" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} name="Created" />
                          <Line type="monotone" dataKey="resolved" stroke="#10B981" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} name="Resolved" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                        <BarChartIcon size={16} className="text-blue-500" /> MTF ISD Regressions by Month & Status
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={mtfIsdRegressionsTrendData.chartData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip content={<CustomMetricTooltip config={config} />} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                          {mtfIsdRegressionsTrendData.categories.map((status, index) => (
                            <Bar 
                              key={status}
                              dataKey={status}
                              stackId="a"
                              fill={getStatusColor(status, index)}
                              onClick={(data: any) => {
                                if (data && data.issues) {
                                  const statusIssues = data.issues.filter((i: JiraIssue) => i.fields.status?.name === status);
                                  setStickyMetric({ month: data.month, issues: statusIssues, type: `MTF ISD Regression: ${status}` });
                                }
                              }}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2">
                        <BarChartIcon size={16} className="text-indigo-500" /> IT ISD Regressions by Month & Status
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={itIsdRegressionsTrendData.chartData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip content={<CustomMetricTooltip config={config} />} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                          {itIsdRegressionsTrendData.categories.map((status, index) => (
                            <Bar 
                              key={status}
                              dataKey={status}
                              stackId="a"
                              fill={getStatusColor(status, index)}
                              onClick={(data: any) => {
                                if (data && data.issues) {
                                  const statusIssues = data.issues.filter((i: JiraIssue) => i.fields.status?.name === status);
                                  setStickyMetric({ month: data.month, issues: statusIssues, type: `IT ISD Regression: ${status}` });
                                }
                              }}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2">
                          <CheckCircle2 size={16} className="text-emerald-500" /> Resolved Tickets by Priority
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={resPriorityPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            className="cursor-pointer"
                            onClick={(data: any) => setStickyMetric({ 
                              month: tefGlobalMonth === 'All' ? 'In Range' : tefGlobalMonth, 
                              issues: data.issues, 
                              type: `Resolved ${data.name}` 
                            })}
                          >
                            {resPriorityPieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                  <div className="flex justify-between items-center mb-2 gap-4">
                                    <p className="text-[10px] font-bold text-slate-500 uppercase">{data.name}</p>
                                    <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                      Ticket Count
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold">{data.value}</span>
                                    <span className="text-[10px] text-slate-400">({data.issues.length} tickets)</span>
                                  </div>
                                  <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-emerald-400 font-bold italic">
                                    Click slice to see IDs
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2">
                          <CheckCircle2 size={16} className="text-blue-500" /> Resolved Tickets by Issue Types
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={resIssueTypePieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            className="cursor-pointer"
                            onClick={(data: any) => setStickyMetric({ 
                              month: tefGlobalMonth === 'All' ? 'In Range' : tefGlobalMonth, 
                              issues: data.issues, 
                              type: `Resolved ${data.name}` 
                            })}
                          >
                            {resIssueTypePieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                  <div className="flex justify-between items-center mb-2 gap-4">
                                    <p className="text-[10px] font-bold text-slate-500 uppercase">{data.name}</p>
                                    <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                      Ticket Count
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold">{data.value}</span>
                                    <span className="text-[10px] text-slate-400">({data.issues.length} tickets)</span>
                                  </div>
                                  <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-emerald-400 font-bold italic">
                                    Click slice to see IDs
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2">
                          <AlertTriangle size={16} className="text-orange-500" /> Unplanned tickets by Resolution
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={unplannedByResolutionPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            className="cursor-pointer"
                            onClick={(data: any) => setStickyMetric({ 
                              month: 'Unplanned', 
                              issues: data.issues, 
                              type: `Unplanned ${data.name}` 
                            })}
                          >
                            {unplannedByResolutionPieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                  <div className="flex justify-between items-center mb-2 gap-4">
                                    <p className="text-[10px] font-bold text-slate-500 uppercase">{data.name}</p>
                                    <span className="text-[9px] bg-orange-500/20 text-orange-400 px-1.5 py-0.5 rounded border border-orange-500/30">
                                      Unplanned
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold">{data.value} Tickets</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex flex-col">
                          <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2">
                            <BarChartIcon size={16} className="text-blue-500" /> Unplanned tickets by Issue Type
                          </h4>
                          <span className="text-[10px] text-slate-400 ml-6 uppercase font-black tracking-widest">Global Distribution</span>
                        </div>
                        
                        {/* Summary Card Integrated Here */}
                        <div className="bg-orange-50 border border-orange-100 px-3 py-1.5 rounded-lg flex items-center gap-3 shadow-sm group hover:shadow-md transition-all">
                          <div className="flex flex-col">
                            <span className="text-[8px] font-black text-orange-400 uppercase tracking-widest leading-none">Unplanned</span>
                            <h3 className="text-sm font-black text-orange-700 leading-none">{unplannedIssues.length}</h3>
                          </div>
                          <AlertTriangle size={12} className="text-orange-500" />
                        </div>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={unplannedByIssueTypePieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            className="cursor-pointer"
                            onClick={(data: any) => setStickyMetric({ 
                              month: 'Unplanned', 
                              issues: data.issues, 
                              type: `Unplanned ${data.name}` 
                            })}
                          >
                            {unplannedByIssueTypePieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                  <div className="flex justify-between items-center mb-2 gap-4">
                                    <p className="text-[10px] font-bold text-slate-500 uppercase">{data.name}</p>
                                    <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                      Issue Type
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold">{data.value} Tickets</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    {q2AchievementData && (
                      <div className="md:col-span-2 p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl -mr-16 -mt-16" />
                        <div className="relative flex flex-col md:flex-row items-center gap-10">
                          <div className="w-[180px] h-[180px] shrink-0 relative">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={q2AchievementData.chartData}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={65}
                                  outerRadius={85}
                                  paddingAngle={0}
                                  dataKey="value"
                                  stroke="none"
                                  startAngle={100}
                                  endAngle={-260}
                                >
                                  {q2AchievementData.chartData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.fill} />
                                  ))}
                                </Pie>
                              </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-3xl font-black text-white">{q2AchievementData.percentage}%</span>
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Achieved</span>
                            </div>
                          </div>

                          <div className="flex-1 space-y-6">
                            <div>
                              <h3 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                                <Shield className="text-blue-400 w-5 h-5" fill="currentColor" fillOpacity={0.2} />
                                Q2 Milestone Achievement Tracker
                              </h3>
                              <p className="text-slate-400 text-xs mt-1 font-medium">Measuring delivery rate for tickets with sprint milestone labels (Sim_Q2_S*, RC_Q2_S*)</p>
                            </div>

                            <div className="grid grid-cols-3 gap-4">
                              <div 
                                onClick={() => { setQ2MetricView(null); setSelectedQ2Label(null); }}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  (q2MetricView === null && selectedQ2Label === null) ? "bg-white/10 border-white/20 shadow-lg" : "bg-white/5 border-white/10 hover:bg-white/10"
                                )}
                              >
                                <span className="text-[9px] font-bold text-slate-500 uppercase block mb-1">Total scoped</span>
                                <span className="text-xl font-black text-white">{q2AchievementData.total}</span>
                              </div>
                              <div 
                                onClick={() => setQ2MetricView('achieved')}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  q2MetricView === 'achieved' ? "bg-emerald-500/20 border-emerald-500/40 shadow-lg" : "bg-emerald-500/10 border-emerald-500/20 hover:bg-emerald-500/20"
                                )}
                              >
                                <span className={cn("text-[9px] font-bold uppercase block mb-1", q2MetricView === 'achieved' ? "text-emerald-400" : "text-emerald-500")}>Achieved</span>
                                <span className="text-xl font-black text-emerald-400">{q2AchievementData.achieved}</span>
                              </div>
                              <div 
                                onClick={() => setQ2MetricView('remaining')}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  q2MetricView === 'remaining' ? "bg-blue-500/20 border-blue-500/40 shadow-lg" : "bg-slate-800 border-slate-700 hover:bg-slate-700"
                                )}
                              >
                                <span className={cn("text-[9px] font-bold uppercase block mb-1", q2MetricView === 'remaining' ? "text-blue-400" : "text-slate-500")}>In Progress</span>
                                <span className="text-xl font-black text-slate-300">{q2AchievementData.remaining}</span>
                              </div>
                            </div>
                            
                            {(q2MetricView || selectedQ2Label) && (
                              <motion.div 
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="bg-white/5 rounded-xl border border-white/10 p-4 max-h-[300px] overflow-y-auto custom-scrollbar"
                              >
                                <div className="flex items-center justify-between mb-3">
                                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                    {selectedQ2Label && (
                                      <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-400 rounded border border-blue-500/30 text-[8px]">{selectedQ2Label}</span>
                                    )}
                                    {q2MetricView === 'achieved' ? 'Achieved Tickets' : q2MetricView === 'remaining' ? 'In Progress Tickets' : 'Tickets'} 
                                    ({
                                      (q2MetricView === 'achieved' 
                                        ? q2AchievementData.achievedIssues 
                                        : q2MetricView === 'remaining' 
                                          ? q2AchievementData.remainingIssues 
                                          : q2AchievementData.issues
                                      ).filter(i => !selectedQ2Label || i.fields.labels?.includes(selectedQ2Label)).length
                                    })
                                  </h4>
                                  <button 
                                    onClick={() => { setQ2MetricView(null); setSelectedQ2Label(null); }} 
                                    className="text-[10px] font-bold text-slate-500 hover:text-white uppercase transition-colors"
                                  >
                                    Close
                                  </button>
                                </div>
                                <div className="space-y-2">
                                  {(q2MetricView === 'achieved' 
                                    ? q2AchievementData.achievedIssues 
                                    : q2MetricView === 'remaining' 
                                      ? q2AchievementData.remainingIssues 
                                      : q2AchievementData.issues
                                  )
                                  .filter(i => !selectedQ2Label || i.fields.labels?.includes(selectedQ2Label))
                                  .map(issue => (
                                    <a 
                                      key={issue.key}
                                      href={getJiraLink(config?.url || 'https://jira.technica-engineering.net', issue.key)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="flex items-center justify-between p-2 rounded bg-white/5 border border-white/5 hover:bg-white/10 transition-all group"
                                    >
                                      <div className="flex flex-col gap-0.5">
                                        <span className="text-[10px] font-black text-blue-400 group-hover:text-blue-300">{issue.key}</span>
                                        <span className="text-[11px] text-slate-300 line-clamp-1">{issue.fields.summary}</span>
                                      </div>
                                      <div className="flex flex-col items-end shrink-0">
                                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-slate-400 font-bold uppercase">{issue.fields.status?.name}</span>
                                        <div className="flex gap-1 mt-1">
                                          {issue.fields.labels?.filter(l => Q2_LABELS.includes(l)).map(l => (
                                            <span key={l} className="text-[8px] text-slate-500">{l}</span>
                                          ))}
                                        </div>
                                      </div>
                                    </a>
                                  ))}
                                </div>
                              </motion.div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                   </div>
              </Card>


            </div>
          )}

          {view === 'pi_planning' && (
            <div className="space-y-8 pb-12">
               {/* Global Metrics Highlights */}
               <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                 <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110">
                      <BarChartIcon size={120} />
                    </div>
                    <div className="relative z-10">
                      <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mb-6 border border-blue-100">
                        <AlertTriangle size={24} />
                      </div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Unplanned ticket Q2</p>
                      <div className="flex items-baseline gap-3">
                        <h3 className="text-4xl font-black text-slate-800 tracking-tighter">{unplannedInfraIssues.length}</h3>
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Tickets</span>
                      </div>
                      <p className="mt-4 text-[11px] text-slate-500 font-medium leading-relaxed">
                        Global tracking for <span className="font-bold text-blue-600">Unplanned_Q2_26_Infra</span> tagged items across all projects.
                      </p>
                      <button 
                        onClick={() => setStickyMetric({ 
                          month: 'Global', 
                          issues: unplannedInfraIssues, 
                          type: 'Unplanned Infrastructure (Q2_26)' 
                        })}
                        className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                      >
                        Explore Tickets
                      </button>
                    </div>
                 </div>

                 <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Unplanned tickets by Resolution</p>
                    <div className="w-full h-[320px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={globalUnplannedByResolutionData}
                            cx="50%"
                            cy="45%"
                            innerRadius={35}
                            outerRadius={65}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                            onClick={(data: any) => setStickyMetric({ 
                              month: 'Global', 
                              issues: data.issues, 
                              type: `Unplanned Infra: ${data.name}` 
                            })}
                            className="cursor-pointer outline-none"
                          >
                            {globalUnplannedByResolutionData.map((entry, index) => (
                              <Cell key={`cell-res-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                  <p className="font-black uppercase tracking-widest text-slate-500 mb-1">{data.name}</p>
                                  <div className="flex justify-between gap-4">
                                    <p className="font-bold">{data.value} Tickets</p>
                                    <p className="text-blue-400 font-black">{((data.value / unplannedInfraIssues.length) * 100).toFixed(1)}%</p>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend 
                            verticalAlign="bottom" 
                            align="center"
                            iconType="circle"
                            iconSize={8}
                            layout="horizontal"
                            wrapperStyle={{ 
                              paddingTop: '20px',
                              fontSize: '8px', 
                              fontWeight: '900',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em',
                              width: '100%',
                              lineHeight: '1.5'
                            } as React.CSSProperties} 
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                 </div>

                 <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Unplanned Tickets by Issue</p>
                    <div className="w-full h-[320px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={globalUnplannedByIssueTypeData}
                            cx="50%"
                            cy="45%"
                            innerRadius={35}
                            outerRadius={65}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                            onClick={(data: any) => setStickyMetric({ 
                              month: 'Global', 
                              issues: data.issues, 
                              type: `Unplanned Infra: ${data.name}` 
                            })}
                            className="cursor-pointer outline-none"
                          >
                            {globalUnplannedByIssueTypeData.map((entry, index) => (
                              <Cell key={`cell-type-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={(props: any) => {
                            if (props.active && props.payload && props.payload.length) {
                              const data = props.payload[0].payload;
                              return (
                                <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                  <p className="font-black uppercase tracking-widest text-slate-500 mb-1">{data.name}</p>
                                  <div className="flex justify-between gap-4">
                                    <p className="font-bold">{data.value} Tickets</p>
                                    <p className="text-blue-400 font-black">{((data.value / unplannedInfraIssues.length) * 100).toFixed(1)}%</p>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }} />
                          <Legend 
                            verticalAlign="bottom" 
                            align="center"
                            iconType="circle"
                            iconSize={8}
                            layout="horizontal"
                            wrapperStyle={{ 
                              paddingTop: '20px',
                              fontSize: '8px', 
                              fontWeight: '900',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em',
                              width: '100%',
                              lineHeight: '1.5'
                            } as React.CSSProperties} 
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                 </div>
               </div>

               {/* Moved Linked Issues Analysis */}
               {linkedIssuesMetrics && (
                  <div className="p-8 bg-blue-50/50 border border-blue-100 rounded-[3rem] shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-12 opacity-5">
                       <Layers size={140} className="text-blue-600" />
                    </div>
                    <div className="flex flex-col md:flex-row gap-16 items-start relative z-10">
                      <div className="flex-1">
                        <div className="flex items-center gap-6 mb-8">
                          <div className="w-16 h-16 bg-white text-blue-600 rounded-2xl shadow-sm flex items-center justify-center border border-blue-100">
                            <Layers size={32} />
                          </div>
                          <div className="flex flex-col">
                            <h3 className="text-3xl font-black text-slate-800 tracking-tight leading-none mb-2">Pi planning Q2 tickets Infra</h3>
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
                              <a 
                                href={`https://jira.technica-engineering.net/browse/${linkedIssuesMetrics.parentKey}`} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-[11px] font-black text-blue-600 uppercase tracking-widest font-mono hover:underline"
                              >
                                Tickets linked to {linkedIssuesMetrics.parentKey}
                              </a>
                            </div>
                          </div>
                        </div>

                        
                        <div className="grid grid-cols-1 gap-8">
                           <div 
                              onClick={() => setStickyMetric({ 
                                month: 'All Linked', 
                                issues: linkedIssuesData, 
                                type: `Linked to ${linkedIssuesMetrics.parentKey}` 
                              })}
                              className="bg-white p-8 rounded-3xl border border-blue-100 shadow-sm transition-all hover:shadow-xl hover:-translate-y-1 cursor-pointer group max-w-sm"
                           >
                              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 group-hover:text-blue-500 transition-colors">Total linked tickets</p>
                              <div className="flex items-baseline gap-2">
                                <p className="text-5xl font-black text-slate-800 tracking-tighter">{linkedIssuesMetrics.total}</p>
                                <span className="text-sm font-bold text-slate-400 uppercase tracking-widest">Tickets</span>
                              </div>
                           </div>
                        </div>
                        

                      </div>
                      
                      <div className="w-full md:w-[480px] bg-white rounded-[2.5rem] border border-blue-100 shadow-2xl p-10 flex flex-col items-center">
                         <div className="w-full flex items-center justify-between mb-10 pb-6 border-b border-slate-50">
                           <p className="text-[12px] font-black text-slate-500 uppercase tracking-widest">Resolution Breakdown</p>
                           <div className="px-3 py-1 bg-blue-600 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-lg shadow-blue-200 animate-pulse">Live Cluster</div>
                         </div>
                         
                         <div className="w-full h-[380px]">
                           <ResponsiveContainer width="100%" height={380}>
                              <PieChart>
                                <Pie
                                  data={linkedIssuesMetrics.pieData}
                                  cx="50%"
                                  cy="45%"
                                  innerRadius={70}
                                  outerRadius={105}
                                  paddingAngle={10}
                                  dataKey="value"
                                  nameKey="name"
                                  label={({ name, percent }) => `${(percent * 100).toFixed(0)}%`}
                                  className="cursor-pointer outline-none"
                                  onClick={(data: any) => setStickyMetric({ 
                                    month: 'Linked Analytics', 
                                    issues: data.issues, 
                                    type: `Linked: ${data.name}` 
                                  })}
                                >
                                  {linkedIssuesMetrics.pieData.map((_entry, index) => (
                                    <Cell 
                                      key={`cell-link-global-${index}`} 
                                      fill={['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#6366F1'][index % 7]} 
                                      strokeWidth={0}
                                      className="transition-all duration-500 hover:opacity-80"
                                    />
                                  ))}
                                </Pie>
                                <Tooltip content={(props: any) => {
                                  if (props.active && props.payload && props.payload.length) {
                                    const data = props.payload[0].payload;
                                    return (
                                      <div className="bg-slate-900 border border-slate-700 p-4 rounded-2xl shadow-2xl text-slate-200 min-w-[200px]">
                                        <div className="flex justify-between items-center mb-3">
                                          <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{data.name}</p>
                                          <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                                        </div>
                                        <div className="flex items-center justify-between gap-6">
                                          <span className="text-lg font-black">{data.value} Tickets</span>
                                          <span className="text-xs text-slate-400 font-bold">({((data.value / linkedIssuesMetrics.total) * 100).toFixed(1)}%)</span>
                                        </div>
                                        <div className="mt-3 pt-3 border-t border-slate-800 text-[10px] text-blue-400 font-black italic tracking-wide">
                                          Explore Cluster IDs
                                        </div>
                                      </div>
                                    );
                                  }
                                  return null;
                                }} />
                                <Legend 
                                  verticalAlign="bottom" 
                                  align="center"
                                  iconType="circle"
                                  wrapperStyle={{ 
                                    paddingTop: '40px',
                                    fontSize: '10px', 
                                    fontWeight: '900',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.08em'
                                  }} 
                                />
                              </PieChart>
                           </ResponsiveContainer>
                         </div>
                      </div>
                    </div>
                  </div>
               )}
            </div>
          )}

          {view === 'sprint_explorer' && (
            <div className={cn(
              "grid grid-cols-1 gap-6 items-start transition-all duration-500",
              showProposals ? "xl:grid-cols-[1fr_400px]" : "grid-cols-1"
            )}>
              <div className="space-y-6 min-w-0">
                <div className="flex flex-col lg:flex-row gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm items-end">
                  <div className="flex flex-col gap-2 flex-1">
                    <label className="text-[10px] font-black text-slate-400 border border-transparent uppercase tracking-widest pl-1">Target Sprint</label>
                    <select 
                      value={selectedSprint} 
                      onChange={(e) => setSelectedSprint(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-100 transition-all text-sm font-medium text-slate-700"
                    >
                      <option value="All">All Sprints</option>
                      {uniqueSprints.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-col gap-2 flex-1">
                    <label className="text-[10px] font-black text-slate-400 border border-transparent uppercase tracking-widest pl-1">Component Focus</label>
                    <select 
                      value={selectedExplorerComp} 
                      onChange={(e) => setSelectedExplorerComp(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-100 transition-all text-sm font-medium text-slate-700"
                    >
                      <option value="All">All Components</option>
                      {TEF_COMPONENTS.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="bg-white h-[64px] min-w-[220px] px-4 py-2 rounded-2xl border border-slate-200 flex items-center gap-4 shrink-0 shadow-sm relative overflow-hidden group hover:border-emerald-200 transition-all">
                    <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 opacity-20" />
                    <div className="w-12 h-12 relative shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={explorerAchievementData.data}
                            cx="50%"
                            cy="50%"
                            innerRadius={16}
                            outerRadius={24}
                            paddingAngle={0}
                            dataKey="value"
                            stroke="none"
                            startAngle={90}
                            endAngle={-270}
                          >
                            {explorerAchievementData.data.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-[10px] font-black text-slate-700">{explorerAchievementData.percentage}%</span>
                      </div>
                    </div>
                    <div className="flex flex-col justify-center">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Achievement</span>
                      <div className="flex items-baseline gap-1">
                        <span className="text-lg font-black text-emerald-600 leading-none">
                          {explorerAchievementData.achieved}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">/ {explorerAchievementData.total}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-separate border-spacing-0">
                      <thead>
                        <tr className="bg-slate-50/50">
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Key</span>
                               <input 
                                 type="text" 
                                 placeholder="..." 
                                 value={explorerColumnFilters.key}
                                 onChange={(e) => setExplorerColumnFilters(prev => ({ ...prev, key: e.target.value }))}
                                 className="text-[9px] w-full px-2 py-1 rounded border border-slate-200 outline-none"
                               />
                            </div>
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Summary</span>
                               <input 
                                 type="text" 
                                 placeholder="..." 
                                 value={explorerColumnFilters.summary}
                                 onChange={(e) => setExplorerColumnFilters(prev => ({ ...prev, summary: e.target.value }))}
                                 className="text-[9px] w-full px-2 py-1 rounded border border-slate-200 outline-none"
                               />
                            </div>
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <MultiSelectFilter 
                              label="Status"
                              options={Array.from(new Set(baseExplorerIssues.map(i => i.fields.status?.name).filter(Boolean))).sort() as string[]}
                              selected={explorerColumnFilters.status}
                              onChange={(vals) => setExplorerColumnFilters(prev => ({ ...prev, status: vals }))}
                            />
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Last Update</span>
                               <div className="h-[26px]" />
                            </div>
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Days Idle</span>
                               <div className="h-[26px]" />
                            </div>
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <MultiSelectFilter 
                              label="Priority"
                              options={Array.from(new Set(baseExplorerIssues.map(i => i.fields.priority?.name).filter(Boolean))).sort() as string[]}
                              selected={explorerColumnFilters.priority}
                              onChange={(vals) => setExplorerColumnFilters(prev => ({ ...prev, priority: vals }))}
                            />
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <MultiSelectFilter 
                              label="Assignee"
                              options={Array.from(new Set(baseExplorerIssues.map(i => i.fields.assignee?.displayName || 'Unassigned'))).sort() as string[]}
                              selected={explorerColumnFilters.assignee}
                              onChange={(vals) => setExplorerColumnFilters(prev => ({ ...prev, assignee: vals }))}
                            />
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top text-right">
                            <MultiSelectFilter 
                              label="Estimate"
                              options={Array.from(new Set(baseExplorerIssues.map(i => (i.fields.customfield_10508 || i.fields.customfield_10016 || i.fields.customfield_10008 || i.fields.customfield_10106 || '-').toString()))).sort() as string[]}
                              selected={explorerColumnFilters.estimate}
                              onChange={(vals) => setExplorerColumnFilters(prev => ({ ...prev, estimate: vals }))}
                              align="right"
                            />
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                               <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Feedback</span>
                               <select 
                                 value={explorerColumnFilters.isBlocked}
                                 onChange={(e) => setExplorerColumnFilters(prev => ({ ...prev, isBlocked: e.target.value }))}
                                 className="text-[9px] w-full px-1 py-1 rounded border border-slate-200 outline-none bg-white"
                               >
                                 <option value="All">All</option>
                                 <option value="Blocked">Blocked</option>
                                 <option value="Not Blocked">Not Blocked</option>
                               </select>
                            </div>
                          </th>
                          <th className="px-4 py-3 border-b border-slate-100 align-top">
                            <div className="flex flex-col gap-2">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Actions</span>
                            </div>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredExplorerIssues.length > 0 ? (
                          filteredExplorerIssues.map((issue) => (
                            <IssueExplorerRow 
                              key={issue.id}
                              issue={issue}
                              feedback={issueFeedback[issue.id] || { notes: [], isBlocked: false }}
                              updateFeedback={(updates) => setIssueFeedback(prev => ({
                                ...prev,
                                [issue.id]: { ...(prev[issue.id] || { notes: [], isBlocked: false }), ...updates }
                              }))}
                              jiraUrl={config.url}
                              q2Labels={Q2_LABELS}
                              onMoveBacklog={(id, comment) => onMoveIssue(id, null, comment)}
                            />
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="px-4 py-12 text-center text-slate-400 font-medium text-sm">
                              No tickets found for this selection
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Proposals Side Panel */}
              <AnimatePresence>
                {showProposals && (
                  <motion.div 
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className="flex flex-col gap-4 sticky top-6 self-start w-full"
                  >
                    <div className="bg-white rounded-3xl border border-orange-200 shadow-xl overflow-hidden flex flex-col max-h-[calc(100vh-120px)]">
                      <div className="px-6 py-4 border-b border-orange-100 bg-orange-50/30 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-orange-100 text-orange-600 rounded-xl">
                            <Archive size={18} />
                          </div>
                          <div className="flex flex-col">
                            <h2 className="text-sm font-black text-slate-700 uppercase tracking-wider">Backlog Proposals</h2>
                            <span className="text-[9px] font-bold text-orange-500 uppercase tracking-widest">
                              {selectedExplorerComp === 'All' ? 'Focus: All Components' : `Focus: ${selectedExplorerComp}`}
                            </span>
                          </div>
                        </div>
                        <button 
                          onClick={() => setShowProposals(false)}
                          className="p-1.5 hover:bg-orange-100 rounded-lg text-orange-400 transition-colors"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="p-4 bg-orange-50/20 border-b border-orange-50 shadow-inner">
                        <div className="flex items-center gap-2">
                          <Filter size={12} className="text-orange-400" />
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                            {selectedSprint === 'All' ? 'Select target to pull tickets' : `Pulling into ${selectedSprint}`}
                          </span>
                        </div>
                      </div>

                      <div className="overflow-y-auto flex-1 custom-scrollbar">
                        {backlogCandidates.length > 0 ? (
                          <div className="divide-y divide-slate-100">
                            {backlogCandidates.map(issue => {
                              return (
                                <div key={issue.id} className="p-4 hover:bg-slate-50 transition-all group">
                                  <div className="flex items-start justify-between gap-2 mb-1">
                                    <div className="flex items-center gap-2">
                                      <a 
                                        href={getJiraLink(config?.url || '', issue.key)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] font-mono font-bold text-orange-600 hover:underline"
                                      >
                                        {issue.key}
                                      </a>
                                      <div className="flex gap-1">
                                        <span className={cn(
                                          "text-[8px] font-black uppercase px-1.5 py-0.5 rounded",
                                          issue.fields.priority?.name === 'Highest' ? "bg-red-100 text-red-600" :
                                          issue.fields.priority?.name === 'High' ? "bg-orange-100 text-orange-600" :
                                          "bg-slate-100 text-slate-500"
                                        )}>
                                          {issue.fields.priority?.name}
                                        </span>
                                        <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 uppercase">
                                          {issue.fields.issuetype?.name}
                                        </span>
                                      </div>
                                    </div>
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100/50">
                                      {issue.fields.status?.name}
                                    </span>
                                  </div>
                                  
                                  <p className="text-[11px] font-medium text-slate-700 leading-snug mb-3 line-clamp-2">
                                    {issue.fields.summary}
                                  </p>

                                  <div className="flex flex-col gap-2 mb-4">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Assignee</span>
                                      <select 
                                        className="text-[10px] bg-white border border-slate-200 rounded px-2 py-0.5 outline-none focus:border-blue-400 transition-all"
                                        value={issue.fields.assignee?.accountId || issue.fields.assignee?.name || issue.fields.assignee?.displayName || 'unassigned'}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          if (val === 'unassigned') {
                                            updateIssue(config, issue.id, { fields: { assignee: null } });
                                            setAllIssues(prev => prev.map(i => i.id === issue.id ? { ...i, fields: { ...i.fields, assignee: null } } : i));
                                          } else {
                                            const selected = availableAssignees.find(a => (a.accountId || a.name || a.displayName) === val);
                                            if (selected) {
                                              const updateData: any = {};
                                              if (selected.accountId) updateData.accountId = selected.accountId;
                                              else if (selected.name) updateData.name = selected.name;
                                              else updateData.name = selected.displayName;

                                              updateIssue(config, issue.id, { fields: { assignee: updateData } });
                                              setAllIssues(prev => prev.map(i => i.id === issue.id ? { ...i, fields: { ...i.fields, assignee: selected } } : i));
                                            }
                                          }
                                        }}
                                      >
                                        <option value="unassigned">Unassigned</option>
                                        {availableAssignees.map(a => {
                                          const id = a.accountId || a.name || a.displayName;
                                          return (
                                            <option key={`${issue.id}-assignee-${id}`} value={id}>{a.displayName}</option>
                                          );
                                        })}
                                      </select>
                                    </div>
                                    <div className="flex items-center gap-2 px-2 py-1 bg-slate-50 rounded-lg border border-slate-100">
                                      {issue.fields.assignee?.avatarUrls?.['16x16'] ? (
                                        <img src={issue.fields.assignee.avatarUrls['16x16']} alt="" className="w-4 h-4 rounded-full" />
                                      ) : (
                                        <div className="w-4 h-4 rounded-full bg-slate-200" />
                                      )}
                                      <span className="text-[10px] font-bold text-slate-600 truncate">
                                        {issue.fields.assignee?.displayName || 'Unassigned'}
                                      </span>
                                    </div>
                                  </div>

                                  <button 
                                    disabled={selectedSprint === 'All'}
                                    onClick={() => {
                                      const targetSprintId = uniqueSprints.find(s => s.name === selectedSprint)?.id;
                                      if (targetSprintId) {
                                        onMoveIssue(issue.id, targetSprintId);
                                      }
                                    }}
                                    className={cn(
                                      "w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                      selectedSprint === 'All' 
                                        ? "bg-slate-50 text-slate-300 border border-slate-100 cursor-not-allowed"
                                        : "bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-100"
                                    )}
                                  >
                                    {selectedSprint === 'All' ? 'Select Sprint First' : 'Pull into Target'}
                                    {selectedSprint !== 'All' && <ArrowRight size={12} />}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="px-6 py-12 text-center">
                            <Archive size={24} className="mx-auto text-slate-200 mb-2" />
                            <p className="text-xs font-medium text-slate-400">No more candidates in backlog</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {view === 'sprint_planning' && (
            <SprintPlanning 
              allIssues={allIssues}
              uniqueSprints={uniqueSprints}
              components={TEF_COMPONENTS}
              issueFeedback={issueFeedback}
              setIssueFeedback={setIssueFeedback}
              onMoveIssue={onMoveIssue}
              onAssignIssue={onAssignIssue}
              jiraUrl={config?.url || ''}
              selectedSprint={sprintPlanningSprint}
              setSelectedSprint={setSprintPlanningSprint}
              selectedComp={sprintPlanningComp}
              setSelectedComp={setSprintPlanningComp}
              selectedAssignees={sprintPlanningAssignees}
              setSelectedAssignees={setSprintPlanningAssignees}
            />
          )}

          {view === 'settings' && (
             <div className="max-w-2xl mx-auto py-12">
                <Card title="Connection Settings">
                   <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium mb-1 block">Jira Base URL</label>
                        <input 
                          type="text" 
                          value={config.url} 
                          onChange={e => setConfig({...config, url: e.target.value})}
                          className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Email Address</label>
                        <input 
                          type="email" 
                          value={config.email} 
                          onChange={e => setConfig({...config, email: e.target.value})}
                          className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">API Access Token</label>
                        <input 
                          type="password" 
                          value={config.token} 
                          onChange={e => setConfig({...config, token: e.target.value})}
                          className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="pt-4 flex gap-3">
                         <button 
                            onClick={fetchData}
                            className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition-colors"
                         >
                            Reconnect & Refresh
                         </button>
                         <button 
                            onClick={() => { localStorage.removeItem('jira_config'); setConfig(null); }}
                            className="flex-1 py-2 border border-red-500 text-red-500 rounded-lg font-bold hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors"
                         >
                            Clear Credentials
                         </button>
                      </div>
                   </div>
                </Card>
             </div>
          )}
        </section>
        </div>
      </main>
    </div>
  );
}

function SidebarItem({ active, onClick, icon: Icon, label, expanded }: { active: boolean; onClick: () => void; icon: any; label: string; expanded: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group relative",
        active 
          ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20" 
          : "text-slate-400 hover:text-white hover:bg-slate-800"
      )}
    >
      <Icon size={18} className={cn(active ? "text-white" : "group-hover:text-white")} />
      <AnimatePresence>
        {expanded && (
          <motion.span 
            initial={{ opacity: 0, x: -5 }} 
            animate={{ opacity: 1, x: 0 }} 
            exit={{ opacity: 0, x: -5 }}
            className="text-sm font-medium whitespace-nowrap"
          >
            {label}
          </motion.span>
        )}
      </AnimatePresence>
      {!expanded && (
        <div className="absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 px-2 py-1 bg-slate-900 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-[100] border border-slate-700">
          {label}
        </div>
      )}
    </button>
  );
}

function SetupView({ onFinish }: { onFinish: (c: JiraConfig) => void }) {
  const [url] = useState('https://jira.technica-engineering.net');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleConnect = async () => {
    setStatus('testing');
    setErrorMessage(null);
    try {
      await testConnection({ url, email, token });
      setStatus('success');
      
      // Admin user check
      const adminUsers = ['yriahi', 'zguermazi', 'snsir', 'nkeskes'];
      const role: 'admin' | 'user' = adminUsers.includes(email.split('@')[0].toLowerCase()) ? 'admin' : 'user';
      
      setTimeout(() => onFinish({ url, email, token, role }), 1000);
    } catch (e: any) {
      console.error(e);
      setStatus('error');
      setErrorMessage(e.error || e.details || "Connection check failed. Please verify credentials.");
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-10 shadow-2xl overflow-hidden relative"
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-600" />
        
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-xl shadow-blue-600/20">
            <Shield className="text-white" size={32} />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Connect to INFRA FlowGuard</h2>
          <p className="text-zinc-500 text-sm"></p>
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between items-center px-1">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Username</label>
            </div>
            <input 
              className="w-full h-14 bg-zinc-800 border border-zinc-700 rounded-2xl px-5 text-white outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 transition-all placeholder:text-zinc-600"
              placeholder="Username"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
             <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest px-1">Password</label>
            <input 
              type="password"
              className="w-full h-14 bg-zinc-800 border border-zinc-700 rounded-2xl px-5 text-white outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 transition-all placeholder:text-zinc-600"
              placeholder="Enter password..."
              value={token}
              onChange={e => setToken(e.target.value)}
            />
          </div>

          {errorMessage && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
              className="p-3 bg-red-900/20 border border-red-500/50 rounded-xl text-xs text-red-400"
            >
              {errorMessage}
            </motion.div>
          )}

          <button 
            disabled={status === 'testing' || !token || !email}
            onClick={handleConnect}
            className={cn(
              "w-full h-14 rounded-2xl font-bold flex items-center justify-center gap-3 transition-all transform active:scale-95 shadow-lg",
              status === 'testing' ? "bg-zinc-800 text-zinc-500" :
              status === 'error' ? "bg-red-600 text-white shadow-red-600/20" :
              status === 'success' ? "bg-emerald-600 text-white shadow-emerald-600/20" :
              "bg-blue-600 text-white hover:bg-blue-700 shadow-blue-600/30"
            )}
          >
            {status === 'testing' && <RefreshCw className="animate-spin" size={20} />}
            {status === 'success' && <CheckCircle2 size={22} />}
            {status === 'error' && <XCircle size={22} />}
            
            <span>
              {status === 'testing' ? 'Testing Link...' : 
               status === 'success' ? 'Authenticated!' : 
               status === 'error' ? 'Connection Failed' : 'Connect'}
            </span>
          </button>
        </div>


      </motion.div>
    </div>
  );
}
