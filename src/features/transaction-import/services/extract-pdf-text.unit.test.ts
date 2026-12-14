import { extractPdfText } from './extract-pdf-text';

const mockInvoke = jest.fn();
jest.mock('@/shared/lib/supabase/client', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));

const file = { size: 3 } as unknown as Blob;

describe('extractPdfText', () => {
  it('posts the PDF and returns its text items', async () => {
    const items = [{ page: 1, x: 1, y: 2, w: 3, str: 'TRANSAÇÕES' }];
    mockInvoke.mockResolvedValueOnce({ data: { pageCount: 1, items }, error: null });
    await expect(extractPdfText(file)).resolves.toEqual(items);
    expect(mockInvoke).toHaveBeenCalledWith('extract-pdf-text', { body: file, headers: { 'Content-Type': 'application/pdf' } });
  });

  it('surfaces the error code the function returned', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { name: 'FunctionsHttpError', context: { status: 422, json: async () => ({ error: 'pdf_unreadable' }) } } });
    await expect(extractPdfText(file)).rejects.toThrow('pdf_unreadable');
  });

  it('falls back to the HTTP status when the body has no code', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { name: 'FunctionsHttpError', context: { status: 502, json: async () => { throw new Error('not json'); } } } });
    await expect(extractPdfText(file)).rejects.toThrow('http_502');
  });

  it('reports network and relay failures as network_error', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { name: 'FunctionsFetchError', context: {} } });
    await expect(extractPdfText(file)).rejects.toThrow('network_error');
  });
});
