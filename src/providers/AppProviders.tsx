// src/providers/AppProviders.tsx
'use client';

import React from 'react';
import { PharmacyProvider } from '@/contexts/PharmacyContext';
import { ToastProvider } from '@/components/ui/Toast';
import { Toaster as SonnerToaster } from 'sonner';
import { Toaster as HotToaster } from 'react-hot-toast';

interface AppProvidersProps {
  children: React.ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ToastProvider>
      <PharmacyProvider>
        {children}
        <SonnerToaster position="top-right" richColors closeButton />
        <HotToaster position="top-right" />
      </PharmacyProvider>
    </ToastProvider>
  );
}