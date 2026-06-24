import React, { useState } from "react";
import { 
  auth, 
  getGoogleProvider 
} from "../firebase";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signInWithPopup,
  updateProfile
} from "firebase/auth";
import { 
  Cpu, 
  Lock, 
  Mail, 
  User, 
  ShieldCheck, 
  Terminal, 
  ArrowRight,
  AlertTriangle
} from "lucide-react";

interface LoginProps {
  onAuthSuccess: (user: any) => void;
}

export default function Login({ onAuthSuccess }: LoginProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    if (isSignUp && !displayName.trim()) {
      setErrorMessage("Agent Cadet name is required.");
      setLoading(false);
      return;
    }

    try {
      if (isSignUp) {
        const userCred = await createUserWithEmailAndPassword(auth, email, password);
        // Set displayName
        await updateProfile(userCred.user, {
          displayName: displayName
        });
        
        onAuthSuccess({
          id: userCred.user.uid,
          name: displayName,
          email: userCred.user.email,
          picture: null,
          isMock: false
        });
      } else {
        const userCred = await signInWithEmailAndPassword(auth, email, password);
        onAuthSuccess({
          id: userCred.user.uid,
          name: userCred.user.displayName || userCred.user.email?.split("@")[0] || "User",
          email: userCred.user.email,
          picture: userCred.user.photoURL,
          isMock: false
        });
      }
    } catch (err: any) {
      console.error("Authentication error:", err);
      let cleanMsg = "Authentication failed. Please verify credentials.";
      if (err.code === "auth/email-already-in-use") {
        cleanMsg = "This cadet email terminal is already registered.";
      } else if (err.code === "auth/invalid-credential") {
        cleanMsg = "Denied. Invalid console access key or email.";
      } else if (err.code === "auth/weak-password") {
        cleanMsg = "Key strength insufficient. Choose at least 6 characters.";
      } else if (err.code === "auth/invalid-email") {
        cleanMsg = "Invalid email formatting.";
      }
      setErrorMessage(cleanMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMessage(null);
    setLoading(true);
    try {
      const provider = getGoogleProvider();
      const result = await signInWithPopup(auth, provider);
      
      onAuthSuccess({
        id: result.user.uid,
        name: result.user.displayName || result.user.email?.split("@")[0] || "User",
        email: result.user.email,
        picture: result.user.photoURL,
        isMock: false
      });
    } catch (err: any) {
      console.error("Google SSO error:", err);
      if (err.code !== "auth/popup-closed-by-user") {
        setErrorMessage("SSO Handshake failed: " + (err.message || err.code));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#05070a] text-slate-300 font-sans p-4 md:p-8 flex items-center justify-center relative overflow-hidden select-none selection:bg-[#00f0ff] selection:text-black">
      {/* Decorative Background Matrix Grids */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] pointer-events-none" />
      
      {/* Abstract Neon Accent Orbs */}
      <div className="absolute top-1/4 left-1/4 w-80 h-80 bg-[#00f0ff]/5 rounded-full filter blur-[120px] pointer-events-none animate-pulse" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-teal-500/5 rounded-full filter blur-[120px] pointer-events-none animate-pulse duration-4000" />

      <div className="w-full max-w-md bg-[#0a0d14] border border-[#00f0ff]/20 p-6 md:p-8 relative transition-all duration-300 shadow-[0_0_50px_rgba(0,240,255,0.03)] hover:shadow-[0_0_60px_rgba(0,240,255,0.06)] z-10">
        
        {/* Decorative corner trims */}
        <div className="absolute -top-[1px] -left-[1px] w-4 h-4 border-t-2 border-l-2 border-[#00f0ff]" />
        <div className="absolute -top-[1px] -right-[1px] w-4 h-4 border-t-2 border-r-2 border-[#00f0ff]" />
        <div className="absolute -bottom-[1px] -left-[1px] w-4 h-4 border-b-2 border-l-2 border-[#00f0ff]" />
        <div className="absolute -bottom-[1px] -right-[1px] w-4 h-4 border-b-2 border-r-2 border-[#00f0ff]" />

        {/* Brand Header */}
        <div className="text-center mb-8 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#00f0ff]/5 border border-[#00f0ff]/20 font-mono text-[10px] text-[#00f0ff] uppercase tracking-[0.2em] mb-2">
            <Cpu size={12} className="animate-spin duration-3000" />
            <span>MOMENTUM SECURITY CONSOLE v1.0.6</span>
          </div>
          
          <h1 className="font-mono text-3xl font-black text-[#00f0ff] tracking-tighter uppercase">
            MOMENTUM AI
          </h1>
          <p className="text-xs text-slate-500 uppercase tracking-wider font-mono">
            {isSignUp ? "Register cadet account profile" : "Acknowledge system credentials"}
          </p>
        </div>

        {/* Dynamic Error Status Terminal */}
        {errorMessage && (
          <div className="mb-6 p-3 bg-rose-950/20 border border-rose-500/30 text-rose-400 text-xs font-mono flex items-start gap-2.5 animate-bounce">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-400" />
            <div className="space-y-0.5">
              <span className="font-bold block text-rose-300">SECURITY EXCEPTION:</span>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        {/* Main email/password form */}
        <form onSubmit={handleEmailAuth} className="space-y-4">
          
          {isSignUp && (
            <div className="space-y-1">
              <label className="block text-[10px] font-mono text-[#00f0ff]/70 uppercase tracking-widest pl-1">
                Cadet Title / Full Name
              </label>
              <div className="relative">
                <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  required
                  placeholder="e.g. Alexis Pendelton"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#0e121a] border border-[#00f0ff]/10 hover:border-[#00f0ff]/30 focus:border-[#00f0ff] focus:ring-1 focus:ring-[#00f0ff]/20 rounded text-slate-200 text-sm focus:outline-none transition-all font-mono"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[10px] font-mono text-[#00f0ff]/70 uppercase tracking-widest pl-1">
              Network Email Address
            </label>
            <div className="relative">
              <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                required
                placeholder="identity@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#0e121a] border border-[#00f0ff]/10 hover:border-[#00f0ff]/30 focus:border-[#00f0ff] focus:ring-1 focus:ring-[#00f0ff]/20 rounded text-slate-200 text-sm focus:outline-none transition-all font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-mono text-[#00f0ff]/70 uppercase tracking-widest pl-1">
              Secure Access Key (Password)
            </label>
            <div className="relative">
              <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="password"
                required
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#0e121a] border border-[#00f0ff]/10 hover:border-[#00f0ff]/30 focus:border-[#00f0ff] focus:ring-1 focus:ring-[#00f0ff]/20 rounded text-slate-200 text-sm focus:outline-none transition-all font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#00f0ff] hover:bg-[#00d0df] active:scale-[0.98] text-black font-semibold font-mono text-xs py-3 uppercase tracking-widest relative overflow-hidden transition-all flex items-center justify-center gap-2 cursor-pointer mt-6 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <Terminal size={14} className="animate-spin" />
                <span>PROCESSING HANDSHAKE...</span>
              </span>
            ) : (
              <>
                <span>{isSignUp ? "INITIALIZE AGENT ACCOUNT" : "AUTHENTICATE CONSOLE"}</span>
                <ArrowRight size={14} />
              </>
            )}
          </button>
        </form>

        {/* Separator */}
        <div className="relative flex items-center justify-center my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#00f0ff]/10" />
          </div>
          <span className="relative px-3 bg-[#0a0d14] font-mono text-[9px] text-slate-500 uppercase tracking-widest">
            OR VERIFY FEDERATED IDENTITY
          </span>
        </div>

        {/* Google federated button */}
        <button
          onClick={handleGoogleAuth}
          disabled={loading}
          className="w-full border border-[#00f0ff]/30 hover:border-[#00f0ff] hover:bg-[#00f0ff]/5 text-slate-200 font-mono text-xs py-2.5 uppercase tracking-wider relative transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {/* Authentic clean vector logo representation for Google */}
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path
              fill="currentColor"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="currentColor"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="currentColor"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22c-.24-.63-.35-1.3-.39-1.39C5.81 14.2 5.83 14.15 5.84 14.09z"
            />
            <path
              fill="currentColor"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>SECURE GOOGLE SIGN-IN</span>
        </button>

        {/* Toggle Account Mode Footer */}
        <div className="mt-8 pt-6 border-t border-[#00f0ff]/10 text-center">
          <p className="text-xs text-slate-500 font-mono">
            {isSignUp ? "Already hold a security key?" : "New to the system protocol?"}
            {" "}
            <button
              onClick={() => {
                setIsSignUp(!isSignUp);
                setErrorMessage(null);
              }}
              className="text-[#00f0ff] hover:underline uppercase pl-1 focus:outline-none tracking-wider text-[11px]"
            >
              {isSignUp ? "Sign In Console" : "Register Cadet Card"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
