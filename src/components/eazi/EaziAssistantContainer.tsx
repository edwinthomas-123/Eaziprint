import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { User } from 'firebase/auth';
import { toast } from 'react-hot-toast';
import { EaziFloatingButton } from './EaziFloatingButton';
import { EaziChatPanel } from './EaziChatPanel';
import { EaziOnboardingModal } from './EaziOnboardingModal';
import { checkPartnerStatus } from '../../utils/partner';
import { signInWithGoogle } from '../../firebase';
import {
  EaziContext,
  EaziMessage,
  EaziQuickAction,
  getContextualGreeting,
  getEaziResponse,
} from '../../services/eaziAssistantService';

interface EaziAssistantContainerProps {
  user: User | null;
}

export const EaziAssistantContainer: React.FC<EaziAssistantContainerProps> = ({ user }) => {
  const location = useLocation();
  const navigate = useNavigate();

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<EaziMessage[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [currentTip, setCurrentTip] = useState<string | undefined>(undefined);
  const [hasUnreadTip, setHasUnreadTip] = useState(false);
  const [isPartnerApproved, setIsPartnerApproved] = useState(false);

  // Check verified partner status asynchronously
  useEffect(() => {
    let isMounted = true;
    if (!user) {
      setIsPartnerApproved(false);
      return;
    }
    if (user.email === 'edwinmoothedan2006@gmail.com') {
      setIsPartnerApproved(true);
      return;
    }

    checkPartnerStatus(user).then((res) => {
      if (isMounted) {
        setIsPartnerApproved(res.isPartner);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [user]);

  // Derive context & user role
  const context: EaziContext = useMemo(() => {
    let role: 'customer' | 'partner' | 'admin' = 'customer';
    if (user?.email === 'edwinmoothedan2006@gmail.com') {
      role = 'admin';
    } else if (isPartnerApproved) {
      role = 'partner';
    }

    const isPartner = isPartnerApproved || role === 'admin';

    return {
      pathname: location.pathname,
      role,
      isPartner,
      isAuthenticated: !!user,
      userEmail: user?.email || undefined,
      displayName: user?.displayName || undefined,
    };
  }, [location.pathname, user, isPartnerApproved]);

  // Reset or initialize greeting when page changes or on first mount
  useEffect(() => {
    const greetingData = getContextualGreeting(context);
    setMessages([
      {
        id: 'msg-init-' + Date.now(),
        sender: 'eazi',
        text: greetingData.greeting,
        timestamp: new Date(),
        pose: greetingData.pose,
        quickActions: greetingData.quickActions,
      },
    ]);
  }, [location.pathname, context.role, context.isPartner]);

  // Contextual Tips per Page (Intelligently shown once, remembered in localStorage)
  useEffect(() => {
    try {
      const dismissedRaw = localStorage.getItem('eazi_dismissed_tips_v1');
      const dismissed: string[] = dismissedRaw ? JSON.parse(dismissedRaw) : [];

      let tipId = '';
      let tipText = '';

      if (location.pathname === '/') {
        tipId = 'tip-home-welcome';
        tipText = 'Welcome to EaziPrints! Upload your document or pick a nearby Kerala shop to print in minutes.';
      } else if (context.isPartner && location.pathname.startsWith('/dashboard')) {
        tipId = 'tip-dash-bridge';
        tipText = 'Quick Tip: Connect your Windows or Mac printer using our Print Bridge for zero-click automatic printing!';
      } else if (location.pathname.startsWith('/store')) {
        tipId = 'tip-store-supplies';
        tipText = 'Looking for copier paper or inks? We deliver genuine 70/75 GSM reams and original cartridges across Kerala.';
      } else if (location.pathname.startsWith('/tools')) {
        tipId = 'tip-tools-pdf';
        tipText = 'Need to shrink a PDF or make a passport photo? Use our free client-side PDF & image tools right here!';
      }

      if (tipId && !dismissed.includes(tipId)) {
        setCurrentTip(tipText);
        setHasUnreadTip(true);
      } else {
        setCurrentTip(undefined);
        setHasUnreadTip(false);
      }
    } catch (_) {}
  }, [location.pathname, context.isPartner]);

  const handleDismissTip = () => {
    setHasUnreadTip(false);
    try {
      const dismissedRaw = localStorage.getItem('eazi_dismissed_tips_v1');
      const dismissed: string[] = dismissedRaw ? JSON.parse(dismissedRaw) : [];
      let tipId = 'tip-general';
      if (location.pathname === '/') tipId = 'tip-home-welcome';
      else if (context.isPartner && location.pathname.startsWith('/dashboard')) tipId = 'tip-dash-bridge';
      else if (location.pathname.startsWith('/store')) tipId = 'tip-store-supplies';
      else if (location.pathname.startsWith('/tools')) tipId = 'tip-tools-pdf';

      if (!dismissed.includes(tipId)) {
        dismissed.push(tipId);
        localStorage.setItem('eazi_dismissed_tips_v1', JSON.stringify(dismissed));
      }
    } catch (_) {}
  };

  const handleSendMessage = async (query: string) => {
    const userMsg: EaziMessage = {
      id: 'msg-user-' + Date.now(),
      sender: 'user',
      text: query,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsTyping(true);

    try {
      const response = await getEaziResponse(query, context, messages);
      const eaziMsg: EaziMessage = {
        id: 'msg-eazi-' + Date.now(),
        sender: 'eazi',
        text: response.text,
        timestamp: new Date(),
        pose: response.pose,
        quickActions: response.quickActions,
        confirmation: response.confirmation,
        redirectTo: response.redirectTo,
      };
      setMessages((prev) => [...prev, eaziMsg]);

      // If the response triggers a page redirection, navigate smoothly
      if (response.redirectTo) {
        setTimeout(() => {
          navigate(response.redirectTo!);
          if (window.innerWidth < 640) {
            setIsChatOpen(false);
          }
        }, 350);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'msg-err-' + Date.now(),
          sender: 'eazi',
          text: "I ran into a temporary hiccup, but I'm right here! Feel free to ask again or check out the suggested options below.",
          timestamp: new Date(),
          pose: 'error',
          quickActions: [
            ...(context.isPartner ? [{ id: 'retry-dash', label: 'Go to Dashboard', path: '/dashboard' }] : []),
            { id: 'retry-store', label: 'Visit Store', path: '/store' },
            { id: 'retry-tools', label: 'PDF Tools', path: '/tools' },
          ],
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleExecuteAction = (action: EaziQuickAction) => {
    // 1. Navigation with Strict Partner-Only Gating
    if (action.path) {
      const isPartnerPath =
        action.path.startsWith('/dashboard') ||
        action.path.startsWith('/shop-setup') ||
        action.path.startsWith('/admin') ||
        action.path.startsWith('/store/admin') ||
        action.path.startsWith('/store/vendor');

      if (isPartnerPath && !context.isPartner) {
        toast.error('Partner shop login required to access this page.');
        return;
      }

      navigate(action.path);
      // Close on mobile so user sees the page
      if (window.innerWidth < 640) {
        setIsChatOpen(false);
      }
      return;
    }

    // 2. Custom App Actions
    if (action.action === 'trigger_login') {
      localStorage.setItem('intendedRole', 'shop');
      signInWithGoogle().then((u) => {
        if (u) toast.success('Signed in to Partner Portal!');
      });
      return;
    }

    if (action.action === 'show_onboarding') {
      setIsOnboardingOpen(true);
      return;
    }

    if (action.action === 'open_print_bridge') {
      if (!context.isPartner) {
        toast.error('Print Bridge is exclusively for verified partner shops.');
        return;
      }
      navigate('/dashboard');
      window.dispatchEvent(new CustomEvent('eaziprints-open-print-bridge'));
      if (window.innerWidth < 640) {
        setIsChatOpen(false);
      }
      return;
    }

    if (action.action === 'explain_upload') {
      handleSendMessage('How do I upload a document to print?');
      return;
    }

    if (action.action === 'tool_compress') {
      navigate('/tools');
      return;
    }

    if (action.action === 'tool_passport') {
      navigate('/tools');
      return;
    }

    if (action.action === 'tool_id') {
      navigate('/tools');
      return;
    }

    if (action.action === 'cancel_order_prompt') {
      if (context.isPartner) {
        navigate('/dashboard');
      } else {
        navigate('/track');
      }
      return;
    }
  };

  const handleResetChat = () => {
    const greetingData = getContextualGreeting(context);
    setMessages([
      {
        id: 'msg-init-' + Date.now(),
        sender: 'eazi',
        text: greetingData.greeting,
        timestamp: new Date(),
        pose: greetingData.pose,
        quickActions: greetingData.quickActions,
      },
    ]);
  };

  const handleCompleteOnboarding = () => {
    setIsOnboardingOpen(false);
    localStorage.setItem('eazi_onboarding_completed_v1', 'true');
  };

  return (
    <>
      {/* Floating Button (always visible in bottom-right) */}
      <EaziFloatingButton
        isOpen={isChatOpen}
        onToggle={() => {
          setIsChatOpen((prev) => !prev);
          handleDismissTip();
        }}
        hasUnreadTip={hasUnreadTip}
        currentTip={currentTip}
        onDismissTip={handleDismissTip}
      />

      {/* Main Support Chat Panel */}
      <EaziChatPanel
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        context={context}
        messages={messages}
        onSendMessage={handleSendMessage}
        onResetChat={handleResetChat}
        onExecuteAction={handleExecuteAction}
        isTyping={isTyping}
        onOpenOnboarding={() => setIsOnboardingOpen(true)}
      />

      {/* Welcome Onboarding Modal */}
      <EaziOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => {
          setIsOnboardingOpen(false);
          localStorage.setItem('eazi_onboarding_completed_v1', 'true');
        }}
        onComplete={handleCompleteOnboarding}
      />
    </>
  );
};
