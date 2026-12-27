import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle } from 'lucide-react';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-navy-950/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            role="dialog"
            aria-modal="true"
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-light-border"
          >
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className="bg-gold-soft border border-gold/35 p-2.5 rounded-xl shrink-0">
                  <AlertCircle className="w-6 h-6 text-gold-dark" aria-hidden="true" />
                </div>
                <div className="flex-1">
                  <h3 className="text-lg font-bold text-navy-900 mb-1.5 font-heading">{title}</h3>
                  <p className="text-sm text-light-text-secondary leading-relaxed">{message}</p>
                </div>
              </div>
            </div>
            <div className="bg-light-bg border-t border-light-border px-6 py-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={onConfirm}
                className="px-4 py-2 rounded-xl bg-white border border-light-border text-light-text-primary hover:bg-light-surface font-semibold text-sm transition-colors"
              >
                {confirmText}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl bg-navy-900 text-white hover:bg-navy-800 font-semibold text-sm shadow-sm transition-colors"
              >
                {cancelText}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ConfirmationModal;
