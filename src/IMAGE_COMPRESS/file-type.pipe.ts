import { BadRequestException, Injectable, PipeTransform } from "@nestjs/common";

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  bytes.every((byte, i) => buffer[offset + i] === byte);

const text = (buffer: Buffer, start: number, end: number) =>
  buffer.subarray(start, end).toString("latin1");

// The file's own first bytes, not the name or type the uploader claims.
export function detectFileType(buffer: Buffer): string | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (text(buffer, 0, 4) === "GIF8") return "image/gif";
  if (text(buffer, 0, 4) === "RIFF" && text(buffer, 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (
    text(buffer, 4, 8) === "ftyp" &&
    /^(heic|heix|hevc|mif1|msf1)$/.test(text(buffer, 8, 12))
  ) {
    return "image/heic";
  }
  if (text(buffer, 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

// Guards the uploads that sign-up forms use before an account exists.
@Injectable()
export class AllowedFileTypePipe implements PipeTransform {
  constructor(private readonly allowPdf = false) {}

  transform(file: Express.Multer.File) {
    const type = file?.buffer && detectFileType(file.buffer);
    if (!type || (type === "application/pdf" && !this.allowPdf)) {
      throw new BadRequestException(
        this.allowPdf
          ? "Please upload an image or a PDF."
          : "Please upload an image.",
      );
    }
    file.mimetype = type;
    return file;
  }
}
