import React, { useState } from 'react';
import { ChevronDown, Crown, RotateCcw, Shield, User, UserCheck } from 'lucide-react';
import { isLocalSandboxActive, SandboxRole, useLocalSandbox } from '../lib/localSandbox';

const ROLE_OPTIONS: {
  id: SandboxRole;
  label: string;
  activeClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'visitor',
    label: 'Visitor',
    activeClass: 'bg-[#262630] text-[#F4F4F6]',
    Icon: User,
  },
  {
    id: 'user',
    label: 'User',
    activeClass: 'bg-[#10B981] text-[#0A0A0C]',
    Icon: UserCheck,
  },
  {
    id: 'admin',
    label: 'Admin',
    activeClass: 'bg-[#F59E0B] text-[#0A0A0C]',
    Icon: Shield,
  },
  {
    id: 'superadmin',
    label: 'Superadmin',
    activeClass: 'bg-[#F43F5E] text-white',
    Icon: Crown,
  },
];

export const LocalSandboxBadge: React.FC = () => {
  if (import.meta.env.PROD || !isLocalSandboxActive()) {
    return null;
  }

  return <LocalSandboxBadgeInner />;
};

const LocalSandboxBadgeInner: React.FC = () => {
  const { active, role, switchRole, resetData } = useLocalSandbox();
  const [collapsed, setCollapsed] = useState(false);

  if (!active) return null;

  const currentOpt = ROLE_OPTIONS.find((opt) => opt.id === role) ?? ROLE_OPTIONS[0];
  const CurrentIcon = currentOpt.Icon;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        aria-label="Expand Local Sandbox controls"
        className="fixed bottom-20 md:bottom-4 right-3 md:right-4 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#131318]/95 backdrop-blur-md border border-[#F59E0B]/50 hover:border-[#F59E0B] rounded-full shadow-2xl text-xs text-[#FBBF24] font-semibold"
      >
        <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
        <CurrentIcon className="w-3.5 h-3.5" />
        <span>Sandbox: {currentOpt.label}</span>
      </button>
    );
  }

  return (
    <div
      aria-label="Local Sandbox Mode controls"
      className="fixed bottom-20 md:bottom-4 right-3 md:right-4 left-3 sm:left-auto z-40 flex flex-wrap items-center justify-between sm:justify-start gap-2 px-3 py-2 bg-[#131318]/95 backdrop-blur-md border border-[#F59E0B]/45 rounded-2xl sm:rounded-full shadow-2xl text-xs"
    >
      <button
        type="button"
        onClick={() => setCollapsed(true)}
        title="Collapse Sandbox bar"
        className="inline-flex items-center gap-1.5 text-[#FBBF24] font-medium pl-1 hover:text-white"
      >
        <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
        <span className="hidden sm:inline">Local Sandbox Mode</span>
        <span className="sm:hidden">Sandbox</span>
        <ChevronDown className="w-3 h-3 opacity-80" />
      </button>

      <div className="hidden sm:block h-4 w-px bg-[#262630]" aria-hidden="true" />

      <div
        role="group"
        aria-label="Sandbox role switcher"
        className="inline-flex flex-wrap items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full gap-0.5"
      >
        {ROLE_OPTIONS.map((opt) => {
          const Icon = opt.Icon;
          const activeRole = role === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => switchRole(opt.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                activeRole
                  ? opt.activeClass
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={resetData}
        title="Reset localStorage sandbox events and memories"
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Reset Seed Data</span>
      </button>
    </div>
  );
};
