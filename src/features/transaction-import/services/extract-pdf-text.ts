import { supabase } from '@/shared/lib/supabase/client';

import type { PdfTextItem } from '../statements/types';

/** Sends a PDF to the extract-pdf-text edge function; throws an Error whose message is an error code. */
export async function extractPdfText(file: Blob): Promise<PdfTextItem[]> {
  const { data, error } = await supabase.functions.invoke('extract-pdf-text', {
    body: file,
    headers: { 'Content-Type': 'application/pdf' },
  });
  if (error) throw new Error(await errorCode(error));
  return (data as { items?: PdfTextItem[] } | null)?.items ?? [];
}

// supabase-js keeps the function's JSON body in error.context (a Response), not in error.message.
async function errorCode(error: { name?: string; context?: { status?: number; json?: () => Promise<unknown> } }): Promise<string> {
  if (error.name !== 'FunctionsHttpError') return 'network_error';
  try {
    const body = (await error.context?.json?.()) as { error?: unknown } | undefined;
    if (typeof body?.error === 'string') return body.error;
  } catch {
    // Not JSON: fall back to the status code.
  }
  return `http_${error.context?.status ?? 'error'}`;
}
