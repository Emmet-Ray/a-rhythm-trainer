"""图片校验与原生历史中的练习查询。"""

import base64
import binascii
import warnings
from io import BytesIO

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai.messages import (
    ModelMessage,
    ToolReturnPart,
)


MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_IMAGES = 3


class MessageImage(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    data: str = Field(max_length=4 * ((MAX_IMAGE_BYTES + 2) // 3))
    media_type: str

    def model_post_init(self, context: object) -> None:
        try:
            content = base64.b64decode(self.data, validate=True)
            if not content or len(content) > MAX_IMAGE_BYTES:
                raise ValueError()
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(BytesIO(content)) as image:
                    expected = {
                        "PNG": "image/png",
                        "JPEG": "image/jpeg",
                        "WEBP": "image/webp",
                    }.get(image.format or "")
                    if (
                        not expected
                        or expected != self.media_type
                        or image.width * image.height > 16_000_000
                        or getattr(image, "n_frames", 1) != 1
                    ):
                        raise ValueError()
                    image.verify()
                # JPEG 的 verify() 不解码像素；重新打开并加载，拒绝头部完整但内容截断的图片。
                with Image.open(BytesIO(content)) as image:
                    image.load()
        except (
            ValueError,
            binascii.Error,
            OSError,
            SyntaxError,
            Image.DecompressionBombError,
            Image.DecompressionBombWarning,
        ) as error:
            raise ValueError(
                "请选择不超过 2 MB、1600 万像素的 PNG、JPEG 或静态 WebP 图片"
            ) from error


def has_exercise(messages: list[ModelMessage], exercise_id: str) -> bool:
    for message in messages:
        for part in message.parts:
            if isinstance(part, ToolReturnPart) and isinstance(part.content, dict):
                exercise = part.content.get("generated_exercise")
                if isinstance(exercise, dict) and exercise.get("id") == exercise_id:
                    return True
    return False
