import React, { useState, useMemo, useEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase.ts';

import Sidebar from './Sidebar.tsx';
import Header from './Header.tsx';
import { PromptCard } from './PromptCard.tsx';
import Login from './Login.tsx';
import Register from './Register.tsx';
import ForgotPassword from './ForgotPassword.tsx';
import PasswordReset from './PasswordReset.tsx';
import Profile from './Profile.tsx';
import FeedbackModal from './FeedbackModal.tsx';
import HistoryPanel from './HistoryPanel.tsx';
import AdminPanel from './AdminPanel.tsx';

import { PROMPTS } from './constants.tsx';
import type { Prompt, UserProfile, PromptState, HistoryItem } from './types.ts';
import { Cog6ToothIcon } from './icons.tsx';

type AuthView = 'login' | 'register' | 'forgotPassword';
type MainView = number | 'profile' | 'admin';
type FeedbackMode = 'feedback' | 'support';

const FullPageLoader: React.FC = () => (
  <div className="bg-gray-900 h-screen w-screen flex items-center justify-center">
    <div className="flex items-center justify-center space-x-2">
      <div className="w-8 h-8 rounded-full animate-pulse bg-blue-400"></div>
      <div className="w-8 h-8 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.2s' }}></div>
      <div className="w-8 h-8 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.4s' }}></div>
    </div>
  </div>
);

type AllPromptStates = Record<number, Partial<PromptState>>;
type AllHistory = Record<number, HistoryItem[]>;

const OfflineBanner: React.FC = () => (
  <div role="status" className="bg-yellow-600 px-4 py-2 text-center text-sm text-white">
    You are offline. Some features may be unavailable.
  </div>
);


export const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<MainView>(PROMPTS[0].id);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authView, setAuthView] = useState<AuthView>('login');
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isInitialViewApplied, setIsInitialViewApplied] = useState(false);

  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [feedbackMode, setFeedbackMode] = useState<FeedbackMode>('feedback');
  const [isHistoryVisible, setIsHistoryVisible] = useState(true);

  const [promptStates, setPromptStates] = useState<AllPromptStates>(() => {
    try {
      const savedStates = window.localStorage.getItem('sahayakAiPromptStates');
      return savedStates ? JSON.parse(savedStates) : {};
    } catch (error) {
      console.error("Could not load prompt states from localStorage", error);
      return {};
    }
  });

  const [history, setHistory] = useState<AllHistory>(() => {
    try {
      const savedHistory = window.localStorage.getItem('sahayakAiHistory');
      return savedHistory ? JSON.parse(savedHistory) : {};
    } catch (error) {
      console.error("Could not load history from localStorage", error);
      return {};
    }
  });


  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('sahayakAiPromptStates', JSON.stringify(promptStates));
    } catch (error) {
      console.error("Could not save prompt states to localStorage", error);
    }
  }, [promptStates]);

  useEffect(() => {
    try {
      window.localStorage.setItem('sahayakAiHistory', JSON.stringify(history));
    } catch (error) {
      console.error("Could not save history to localStorage", error);
    }
  }, [history]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsAuthLoading(false);
      return;
    }

    let active = true;
    let authRevision = 0;
    const client = getSupabaseClient();

    const loadProfile = async (session: Session | null, revision: number) => {
      if (!session) {
        if (active && revision === authRevision) {
          setUser(null);
          setIsAuthLoading(false);
        }
        return;
      }

      const fallbackUser: UserProfile = {
        uid: session.user.id,
        displayName: session.user.user_metadata.display_name ?? null,
        email: session.user.email ?? null,
        role: 'Teacher',
      };

      try {
        const { data, error } = await client
          .from('profiles')
          .select('id, display_name, email, role')
          .eq('id', session.user.id)
          .maybeSingle();
        if (error) throw error;

        if (active && revision === authRevision) {
          setUser(data ? {
            uid: data.id,
            displayName: data.display_name ?? fallbackUser.displayName,
            email: data.email ?? fallbackUser.email,
            role: data.role ?? 'Teacher',
          } : fallbackUser);
          setIsAuthLoading(false);
        }
      } catch (error) {
        console.error('Could not load the Supabase profile; using auth data:', error);
        if (active && revision === authRevision) {
          setUser(fallbackUser);
          setIsAuthLoading(false);
        }
      }
    };

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      const revision = ++authRevision;
      window.setTimeout(() => {
        void loadProfile(session, revision);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (user && !isInitialViewApplied) {
      if (user.role === 'Admin') {
        setCurrentView('admin');
      } else {
        setCurrentView(PROMPTS[0].id);
      }
      setIsInitialViewApplied(true);
    } else if (!user) {
      setIsInitialViewApplied(false);
      setCurrentView(PROMPTS[0].id);
    }
  }, [user, isInitialViewApplied]);

  const handleSelectView = (view: MainView) => {
    setCurrentView(view);
  };

  const handleSelectProfile = () => {
    setCurrentView('profile');
  };

  const handleSelectAdmin = () => {
    setCurrentView('admin');
  };

  const handlePromptStateChange = (id: number, newState: Partial<PromptState>) => {
    setPromptStates(prevStates => ({
      ...prevStates,
      [id]: {
        ...(prevStates[id] || {}),
        ...newState,
      }
    }));
  };

  const handleAddToHistory = (promptId: number, item: Omit<HistoryItem, 'id' | 'timestamp'>) => {
    const newItem: HistoryItem = {
      ...item,
      id: `${Date.now()}-${Math.random()}`,
      timestamp: Date.now()
    };

    setHistory(prev => {
      const newHistoryForPrompt = [newItem, ...(prev[promptId] || [])];
      if (newHistoryForPrompt.length > 50) { // Limit history size
        newHistoryForPrompt.pop();
      }
      return {
        ...prev,
        [promptId]: newHistoryForPrompt
      };
    });
  };

  const handleClearHistory = (promptId: number) => {
    setHistory(prev => {
      const newHistory = { ...prev };
      delete newHistory[promptId];
      return newHistory;
    });
  };

  const handleSelectHistoryItem = (promptId: number, item: HistoryItem) => {
    handlePromptStateChange(promptId, {
      inputValue: item.userInput,
      secondaryInputValue: item.secondaryUserInput || '',
      markdownOutput: item.response,
      youtubeSuggestions: item.youtubeSuggestions,
      inputImage: null,
      inputAudio: null,
    });
    setCurrentView(promptId);
  };

  const handleOpenModal = (mode: FeedbackMode) => {
    setFeedbackMode(mode);
    setIsFeedbackModalOpen(true);
  };

  const handleLogout = async () => {
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const selectedPrompt = useMemo(
    () => typeof currentView === 'number' ? PROMPTS.find((p: Prompt) => p.id === currentView) : null,
    [currentView]
  );

  const headerTitle = useMemo(() => {
    if (currentView === 'profile') return "User Profile";
    if (currentView === 'admin') return "Admin Panel";
    return selectedPrompt?.title || "SahayakAI";
  }, [currentView, selectedPrompt]);

  const headerIcon = useMemo(() => {
    if (currentView === 'profile') return null;
    if (currentView === 'admin') return <Cog6ToothIcon />;
    return selectedPrompt?.icon;
  }, [currentView, selectedPrompt]);


  if (isAuthLoading) {
    return <FullPageLoader />;
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center p-6 text-gray-100">
        <section className="max-w-xl rounded-2xl border border-gray-700 bg-gray-800 p-8 shadow-2xl">
          <h1 className="text-2xl font-bold text-white">Supabase setup required</h1>
          <p className="mt-3 text-gray-300">
            Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to a local
            <code> .env.local</code> file, then restart the development server.
          </p>
        </section>
      </div>
    );
  }

  if (isPasswordRecovery) {
    return <PasswordReset onComplete={() => setIsPasswordRecovery(false)} />;
  }

  if (!user) {
    switch (authView) {
      case 'register':
        return <Register onSwitchView={setAuthView} />;
      case 'forgotPassword':
        return <ForgotPassword onSwitchView={setAuthView} />;
      case 'login':
      default:
        return <Login onSwitchView={setAuthView} />;
    }
  }

  const renderMainContent = () => {
    switch (currentView) {
      case 'profile':
        return <Profile user={user} />;
      case 'admin':
        return <AdminPanel />;
      default:
        return selectedPrompt && (
          <PromptCard
            key={selectedPrompt.id}
            prompt={selectedPrompt}
            persistedState={promptStates[selectedPrompt.id] || {}}
            onStateChange={(newState) => handlePromptStateChange(selectedPrompt.id, newState)}
            onAddToHistory={(item) => handleAddToHistory(selectedPrompt.id, item)}
          />
        );
    }
  }

  return (
    <div className="app-shell flex flex-col h-screen font-sans bg-gray-900">
      {!isOnline && <OfflineBanner />}
      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        mode={feedbackMode}
      />
      <Header
        user={user}
        title={headerTitle}
        icon={headerIcon}
        onSelectProfile={handleSelectProfile}
        onLogout={handleLogout}
        onOpenFeedbackModal={() => handleOpenModal('feedback')}
        onOpenSupportModal={() => handleOpenModal('support')}
        onSelectAdmin={handleSelectAdmin}
      />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          currentView={currentView}
          onSelectView={handleSelectView}
        />
        <div className="flex-1 flex flex-col overflow-y-auto">
          {renderMainContent()}
        </div>
        {typeof currentView === 'number' && (
          <HistoryPanel
            isVisible={isHistoryVisible}
            onToggle={() => setIsHistoryVisible(!isHistoryVisible)}
            history={history[currentView] || []}
            onSelectItem={(item) => handleSelectHistoryItem(currentView, item)}
            onClearHistory={() => handleClearHistory(currentView)}
          />
        )}
      </div>
    </div>
  );
};
