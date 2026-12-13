import React, { useState, useRef, useEffect } from 'react';
import { EaziMascot, EaziPose } from './EaziMascot';
import { EaziMessage, EaziQuickAction, EaziContext } from '../../services/eaziAssistantService';
import { Send, X, RotateCcw, Sparkles, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';

interface EaziChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  context: EaziContext;
  messages: EaziMessage[];
  onSendMessage: (query: string) => void;
  onResetChat: () => void;
  onExecuteAction: (action: EaziQuickAction) => void;
  isTyping: boolean;
  onOpenOnboarding?: () => void;
}

export const EaziChatPanel: React.FC<EaziChatPanelProps> = ({
  isOpen,
  onClose,
  context,
  messages,
  onSendMessage,
  onResetChat,
  onExecuteAction,
  isTyping,
}) => {
  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  // Keyboard shortcut: Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isTyping) return;
    onSendMessage(trimmed);
    setInputValue('');
  };

  // Human-readable section label
  const getSectionLabel = (pathname: string) => {
    if (pathname === '/') return 'Home & Upload';
    if (pathname.startsWith('/dashboard/pricing')) return 'Shop Rates';
    if (pathname.startsWith('/dashboard/setup')) return 'Shop Profile Setup';
    if (pathname.startsWith('/dashboard')) return 'Partner Dashboard';
    if (pathname.startsWith('/store/admin')) return 'Store Inventory';
    if (pathname.startsWith('/store/my-orders')) return 'My Store Orders';
    if (pathname.startsWith('/store')) return 'Supplies Store';
    if (pathname.startsWith('/tools')) return 'PDF Tools';
    if (pathname.startsWith('/pricing')) return 'Partner Plans';
    if (pathname.startsWith('/admin')) return 'Master Admin';
    if (pathname.startsWith('/track')) return 'Order Tracking';
    return 'EaziPrints';
  };

  // Context-aware suggested quick prompts
  const getSuggestedPrompts = (pathname: string, role: string) => {
    if (pathname.startsWith('/dashboard')) {
      return [
        'How do I connect my Windows printer?',
        'How do I change my page rates?',
        'How do order statuses work?',
      ];
    }
    if (pathname.startsWith('/store')) {
      return [
        'What A4 paper reams are in stock?',
        'How does cash on delivery work?',
        'How long does shipping take in Kerala?',
      ];
    }
    if (pathname.startsWith('/tools')) {
      return [
        'How do I compress large PDFs?',
        'How do I make passport photos?',
        'Can I remove passwords from PDF?',
      ];
    }
    if (pathname.startsWith('/pricing')) {
      return [
        'What is included in Business Plus?',
        'Can I use the Starter plan for free?',
        'How do customer payments work?',
      ];
    }
    if (role === 'customer' || role === 'partner') {
      return [
        'How do I upload a document to print?',
        'Where can I buy printer supplies?',
        'How do I track my print order?',
      ];
    }
    return [
      'How does EaziPrints work?',
      'How to setup a print shop?',
      'Browse store supplies',
    ];
  };

  return (
    <div 
      className="fixed right-4 bottom-22 sm:right-6 sm:bottom-26 h-[540px] max-h-[calc(100vh-120px)] bg-white rounded-3xl shadow-2xl border border-slate-200/90 z-50 flex flex-col overflow-hidden transition-all duration-200"
      style={{ width: 'min(410px, calc(100vw - 32px))', maxWidth: '420px', minWidth: '300px' }}
      role="dialog"
      aria-label="Eazi Virtual Assistant Chat"
    >
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white p-3 px-4 flex items-center justify-between shrink-0 shadow-sm relative">
        <div className="flex items-center gap-2.5">
          <div className="relative filter drop-shadow-md shrink-0">
            <EaziMascot pose="welcome" size={38} animate={false} />
            <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 bg-emerald-400 border border-slate-950 rounded-full shadow-xs"></span>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-extrabold tracking-tight">Eazi</h2>
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                Assistant
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Online • {getSectionLabel(context.pathname)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onResetChat}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
            title="Restart conversation"
            aria-label="Restart conversation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
            title="Minimize Eazi chat (Esc)"
            aria-label="Minimize Eazi chat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Message Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'} gap-1.5`}
          >
            <div className={`flex items-start gap-2.5 max-w-[88%] ${msg.sender === 'user' ? 'flex-row-reverse' : ''}`}>
              {msg.sender === 'eazi' && (
                <div className="shrink-0 mt-0.5 select-none filter drop-shadow-xs">
                  <EaziMascot pose={msg.pose || 'avatar'} size={24} animate={false} />
                </div>
              )}

              <div
                className={`p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-indigo-600 text-white rounded-tr-xs font-medium'
                    : 'bg-white text-slate-800 border border-slate-200/80 rounded-tl-xs'
                }`}
              >
                {/* Formatted Text rendering with bold & line-breaks */}
                <div className="whitespace-pre-line space-y-1">
                  {msg.text.split('\n\n').map((paragraph, pIdx) => (
                    <p key={pIdx}>
                      {paragraph.split('**').map((chunk, cIdx) =>
                        cIdx % 2 === 1 ? (
                          <strong key={cIdx} className="font-bold text-indigo-950 dark:text-white">
                            {chunk}
                          </strong>
                        ) : (
                          chunk
                        )
                      )}
                    </p>
                  ))}
                </div>

                {/* Confirmation Box (if message requires user consent) */}
                {msg.confirmation && (
                  <div className="mt-3 p-3 bg-amber-50 border border-amber-200/80 rounded-xl text-amber-900">
                    <div className="flex items-center gap-1.5 font-bold text-xs mb-1.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Action Confirmation</span>
                    </div>
                    <p className="text-xs text-amber-800 mb-2.5">
                      {msg.confirmation.message}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          onExecuteAction({
                            id: msg.confirmation!.action,
                            label: msg.confirmation!.confirmLabel,
                            path: '/dashboard',
                          })
                        }
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg transition shadow-xs cursor-pointer"
                      >
                        {msg.confirmation.confirmLabel}
                      </button>
                      <button
                        onClick={onResetChat}
                        className="px-2.5 py-1.5 bg-white hover:bg-amber-100/60 text-amber-800 text-xs font-semibold rounded-lg border border-amber-300 transition cursor-pointer"
                      >
                        {msg.confirmation.cancelLabel}
                      </button>
                    </div>
                  </div>
                )}

                {/* Embedded Quick Action Chips */}
                {msg.quickActions && msg.quickActions.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {msg.quickActions.map((action) => (
                      <button
                        key={action.id}
                        onClick={() => onExecuteAction(action)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 transition-all duration-150 active:scale-95 cursor-pointer"
                      >
                        <span>{action.label}</span>
                        <ArrowRight className="w-3 h-3 text-indigo-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <span className="text-[10px] text-slate-400 px-10">
              {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        ))}

        {/* Typing indicator */}
        {isTyping && (
          <div className="flex items-center gap-2">
            <div className="shrink-0 select-none filter drop-shadow-xs">
              <EaziMascot pose="thinking" size={24} animate={false} />
            </div>
            <div className="bg-white border border-slate-200 px-3 py-1.5 rounded-2xl rounded-tl-xs flex items-center gap-1.5 text-xs text-slate-500 shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce"></span>
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:0.2s]"></span>
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:0.4s]"></span>
              <span className="ml-1 text-[10px] font-medium text-slate-400">Eazi is thinking...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Questions Pills */}
      <div className="p-2.5 px-3 bg-white border-t border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
        <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
        {getSuggestedPrompts(context.pathname, context.role).map((prompt, idx) => (
          <button
            key={idx}
            onClick={() => onSendMessage(prompt)}
            className="whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 transition cursor-pointer border border-transparent hover:border-indigo-200"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Area */}
      <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200/80 flex items-center gap-2 shrink-0">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Ask Eazi anything about EaziPrints..."
          className="flex-1 text-xs sm:text-sm bg-slate-100/90 border border-slate-200/80 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || isTyping}
          className="p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center shrink-0"
          aria-label="Send question to Eazi"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
