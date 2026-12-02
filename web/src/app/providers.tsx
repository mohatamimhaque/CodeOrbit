import React, { createContext, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { CursorAurora } from "../components/CursorAurora";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  authReady: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  authReady: false,
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

interface ThemeContextValue {
  theme: "dark" | "light";
  toggleTheme: () => void;
  setTheme: (t: "dark" | "light") => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggleTheme: () => {},
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [theme, setThemeState] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("codeorbit_theme");
    return saved === "light" ? "light" : "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("codeorbit_theme", theme);
  }, [theme]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      setAuthReady(true);
      if (event === "SIGNED_OUT") {
        queryClient.clear();
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // Selective Supabase Realtime sync for cross-device updates
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    const channel = supabase
      .channel(`codeorbit-sync-${uid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "codeorbit_problem_progress", filter: `user_id=eq.${uid}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dashboard"] });
          queryClient.invalidateQueries({ queryKey: ["problems"] });
          queryClient.invalidateQueries({ queryKey: ["analytics"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "codeorbit_task_progress", filter: `user_id=eq.${uid}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "codeorbit_profiles", filter: `id=eq.${uid}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["me"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ session, user: session?.user ?? null, authReady, signOut }}>
        <ThemeContext.Provider
          value={{
            theme,
            setTheme: setThemeState,
            toggleTheme: () => setThemeState((p) => (p === "dark" ? "light" : "dark")),
          }}
        >
          <CursorAurora />
          <div className="relative z-10">{children}</div>
        </ThemeContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
};
