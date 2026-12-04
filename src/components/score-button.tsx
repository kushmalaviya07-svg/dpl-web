import React from 'react';
import { motion } from 'framer-motion';
import { motionSettings } from './utils/motionSettings';

type ScoreButtonProps = {
  label: string;
  value: string | number;
  onClick: () => void;
  isDisabled?: boolean;
  className?: string;
  duration?: keyof typeof motionSettings.durations;
};

export const ScoreButton: React.FC<ScoreButtonProps> = ({
  label,
  value,
  onClick,
  isDisabled = false,
  className,
  duration = 'medium',
}) => {
  const token = motionSettings.getDuration(duration);

  return (
    <motion.button
      onClick={onClick}
      disabled={isDisabled}
      className={`w-full py-4 px-6 rounded-xl font-display font-bold text-ember transition-all duration-${token} focus:outline-none focus:ring-2 focus:ring-ember/50 ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-ember/10 hover:scale-105'} ${className || ''}`}
    >
      <span className="flex items-center justify-center gap-2">
        {label}
        <span className="text-2xl">{String(value)}</span>
      </span>
    </motion.button>
  );
};
