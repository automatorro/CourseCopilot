import React, { createContext, useState, useContext, ReactNode, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { User, Plan } from '../types';
import { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { markDemoSessionConverted } from '../services/leadService';

interface AuthContextType {
  user: User | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const userSnapshot = (u: User) =>
  JSON.stringify([u.id, u.email, u.plan, u.role, u.first_name, u.last_name, u.user_metadata, u.app_metadata]);

// supabase-js re-announces the session every time the tab becomes visible again. A new
// object with the same data would re-run every effect that depends on `user`, which
// reloaded the course and unmounted an in-progress generation (D-027).
export const keepSameUser = (previous: User | null, next: User): User =>
  previous && userSnapshot(previous) === userSnapshot(next) ? previous : next;

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    const handleAuthStateChange = async (event: AuthChangeEvent, session: Session | null) => {
      // Only block UI during initial session resolution
      if (!initialized && event === 'INITIAL_SESSION') {
        setLoading(true);
      }
      try {
        if (session?.user) {
          const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

          if (error && error.code !== 'PGRST116') {
            console.error('Error fetching profile:', error);
            // A failed re-check must not log out a user who is already loaded.
            setUser(previous => (previous?.id === session.user.id ? previous : null));
          } else {
            const rawPlan = profile?.plan;
            
            // Handle legacy 'agency' plan by mapping it to Pro internally
            // This prevents fallback to Trial while respecting the user's DB state
            let effectivePlan = rawPlan;
            if (rawPlan === 'agency') {
                effectivePlan = Plan.Pro;
            }

            // Validate that the plan from DB actually exists in our Plan enum
            const isValidPlan = Object.values(Plan).includes(effectivePlan as Plan);
            
            if (!isValidPlan && effectivePlan) {
                console.warn(`[AuthContext] Invalid plan found in profile: "${effectivePlan}". Falling back to ${Plan.Trial}.`);
            }

            const userPlan = isValidPlan ? (effectivePlan as Plan) : Plan.Trial;
            const userRole = (profile?.role as 'admin' | 'user') || 'user';
            const fullUser: User = {
              ...session.user,
              plan: userPlan,
              role: userRole,
              first_name: profile?.first_name,
              last_name: profile?.last_name,
            };
            setUser(previous => keepSameUser(previous, fullUser));
            // Best-effort: if this session was preceded by an anonymous demo,
            // flip the demo_sessions row and drop the local id. Idempotent —
            // subsequent SIGNED_INs on the same browser no-op silently.
            if (event === 'SIGNED_IN') {
              markDemoSessionConverted(session.user.id).catch(() => {});
            }
          }
        } else {
          setUser(null);
        }
      } finally {
        if (!initialized && event === 'INITIAL_SESSION') {
          setLoading(false);
          setInitialized(true);
        }
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      handleAuthStateChange('INITIAL_SESSION', session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Do not block UI on subsequent auth events (e.g., token refresh, tab focus)
      handleAuthStateChange(event, session);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [initialized]);

  const value = {
    user,
    loading,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
