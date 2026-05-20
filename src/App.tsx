import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import Conversation from "@/pages/Conversation";
import ConversationDetail from "@/pages/ConversationDetail";
import Conversations from "@/pages/Conversations";
import Login from "@/pages/Login";
import Settings from "@/pages/Settings";
import Workspace from "@/pages/Workspace";
import { useSessionStore } from "@/store/session-store";

function ProtectedRoute({ children }: { children: JSX.Element }) {
  const isAuthenticated = useSessionStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);

  return null;
}

export default function App() {
  const isAuthenticated = useSessionStore((state) => state.isAuthenticated);

  useEffect(() => {
    document.title = "觅谈 MirrorTalk";
  }, []);

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Navigate to={isAuthenticated ? "/workspace" : "/login"} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/workspace" element={<ProtectedRoute><Workspace /></ProtectedRoute>} />
        <Route path="/conversation" element={<ProtectedRoute><Conversation /></ProtectedRoute>} />
        <Route path="/conversations" element={<ProtectedRoute><Conversations /></ProtectedRoute>} />
        <Route path="/conversations/collections/:collectionMode/:collectionId" element={<ProtectedRoute><Conversations /></ProtectedRoute>} />
        <Route path="/conversations/:conversationId" element={<ProtectedRoute><ConversationDetail /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
