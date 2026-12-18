import {
  Controller,
  Post,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";
import { ImgcompressService } from "./img_compress.service";
import { ImageMimetypeValidationPipe } from "../shared/pipes/validate_img.pipe";
import {
  FileSizeValidationPipe,
  FileSizeValidationPipeHighQuality,
  VideoSizeValidationPipe,
} from "../shared/pipes/file_size.pipe";
import { AllowedFileTypePipe } from "./file-type.pipe";
import { AuthGuard } from "../shared/guards/auth.guard";

@Controller("img_compress")
@ApiTags("img_compress")
export class ImgcompressController {
  constructor(private readonly imgcompressService: ImgcompressService) {}

  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @Post("compress")
  @UseInterceptors(FileInterceptor("file"))
  async uploadFile(
    @UploadedFile(
      new FileSizeValidationPipe(),
      new AllowedFileTypePipe()
    )
    file: Express.Multer.File
  ) {
    return await this.imgcompressService.imgCompressAndUpload(file);
  }

  // Open to sign-up forms, so limited to images and PDFs.
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post("file")
  @UseInterceptors(FileInterceptor("file"))
  async uploadFileToS3(
    @UploadedFile(new FileSizeValidationPipe(), new AllowedFileTypePipe(true))
    file: Express.Multer.File
  ) {
    return await this.imgcompressService.uploadToS3(file);
  }

  @UseGuards(AuthGuard)
  @Post("file/both")
  @UseInterceptors(FilesInterceptor("file", 10)) // Allow up to 10 files, adjust as needed
  async uploadMultipleColorAndBWToS3(
    @UploadedFiles(new FileSizeValidationPipeHighQuality())
    files: Express.Multer.File[]
  ) {
    return await this.imgcompressService.uploadMultipleColorAndBWToS3(files);
  }

  @UseGuards(AuthGuard)
  @Post("video")
  @UseInterceptors(FileInterceptor("file"))
  async uploadVideoToS3(
    @UploadedFile(new VideoSizeValidationPipe()) file: Express.Multer.File
  ) {
    const videoUrl = await this.imgcompressService.uploadToS3(file);
    return {
      url: videoUrl,
      Location: videoUrl,
      status: true,
      message: "Video uploaded successfully"
    };
  }
}
