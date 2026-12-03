import React from 'react';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({ tabs, activeTab, onChange, className = '' }) => {
  return (
    <div className={`flex border-b border-#ECE5D8 gap-1 ${className}`}>
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-2 text-sm font-medium transition-colors border-b-2 -mb-px select-none rounded-xl ${
              isActive
                ? 'border-terracotta-500 bg-terracotta-50 text-forest-500 font-semibold'
                : 'border-transparent text-ink-500 hover:text-ink-900 hover:bg-sand-100 hover:border-ink-300'
            }`}
          >
            {tab.icon && <span className="text-current opacity-80">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`text-xs px-1.5 py-0.2 rounded-full ${
                  isActive ? 'bg-terracotta-100 text-terracotta-700' : 'bg-sand-200 text-ink-600'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

