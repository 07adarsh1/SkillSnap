import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';

export async function extractTextFromPdf(buffer) {
  try {
    // pdf-parse 1.x expects typed-array slice semantics. Buffer.slice()
    // shares memory and can corrupt decoding of compressed PDF streams.
    const data = await pdfParse(Uint8Array.from(buffer));
    return data.text || '';
  } catch (err) {
    // Both upload routes reject empty text before scoring or saving it.
    console.warn('PDF text extraction failed:', err.name);
    return '';
  }
}

export async function extractTextFromDocx(buffer) {
  try {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  } catch (err) {
    console.error('Error parsing DOCX:', err);
    throw new Error('Failed to parse DOCX file');
  }
}

export async function parseResume(file) {
  if (!file || !file.buffer) {
    throw new Error('No file content provided');
  }

  const filename = (file.originalname || '').toLowerCase();
  if (filename.endsWith('.pdf')) {
    return extractTextFromPdf(file.buffer);
  } else if (filename.endsWith('.docx') || filename.endsWith('.doc')) {
    return await extractTextFromDocx(file.buffer);
  } else if (filename.endsWith('.txt')) {
    return file.buffer.toString('utf-8');
  } else {
    // Attempt utf-8 text fallback
    const text = file.buffer.toString('utf-8');
    if (text && text.trim().length > 20) {
      return text;
    }
    throw new Error('Unsupported file format. Please upload a PDF, DOCX, or TXT file.');
  }
}
