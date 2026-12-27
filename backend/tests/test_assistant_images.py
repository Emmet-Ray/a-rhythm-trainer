import base64
from io import BytesIO

import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo
from pydantic import ValidationError
from pydantic_ai import BinaryContent
from pydantic_ai.messages import UserPromptPart

from api.assistant_ui import ChatRequest
from assistant_fakes import post, submit
from assistant.sessions import MessageImage


def picture():
    out = BytesIO()
    Image.new("RGB", (32, 32), "white").save(out, format="PNG")
    return MessageImage(
        data=base64.b64encode(out.getvalue()).decode(), media_type="image/png"
    )


@pytest.mark.parametrize(
    "value",
    [
        {"data": "invalid", "media_type": "image/png"},
        {"data": base64.b64encode(b"not an image").decode(), "media_type": "image/png"},
        {"data": base64.b64encode(b"<svg/>").decode(), "media_type": "image/svg+xml"},
    ],
)
def test_invalid_image_rejected(value):
    with pytest.raises(ValidationError):
        MessageImage.model_validate(value)


def test_image_count_and_media_type():
    image = picture()
    assert ChatRequest.model_validate(submit("s", images=[image] * 3)).image_count == 3
    with pytest.raises(ValidationError):
        ChatRequest.model_validate(submit("s", images=[image] * 4))
    with pytest.raises(ValidationError):
        MessageImage(data=image.data, media_type="image/jpeg")


def test_png_byte_limit():
    # 用合法的 PNG 附加块精确控制文件大小，边界两侧的 Base64 字符数相同。
    limit = 2 * 1024 * 1024
    image = Image.new("RGB", (32, 32))
    original = BytesIO()
    image.save(original, format="PNG")

    def png(size):
        # 每个 PNG 块的长度、类型和校验和共占 12 字节。
        metadata = PngInfo()
        metadata.add(b"paDd", bytes(size - len(original.getvalue()) - 12))
        out = BytesIO()
        image.save(out, format="PNG", pnginfo=metadata)
        assert len(out.getvalue()) == size
        return base64.b64encode(out.getvalue()).decode()

    MessageImage(data=png(limit), media_type="image/png")
    oversized = png(limit + 1)
    with pytest.raises(ValidationError):
        MessageImage(data=oversized, media_type="image/png")


def test_image_only_message_and_text_model(assistant_client, assistant_model):
    image = picture()
    client = assistant_client
    path = "/api/assistant/sessions/picture"
    received = []

    @assistant_model
    async def model(messages, info):
        received.append(
            [
                item.data
                for m in messages
                for p in m.parts
                if isinstance(p, UserPromptPart) and not isinstance(p.content, str)
                for item in p.content
                if isinstance(item, BinaryContent)
            ]
        )
        yield "已识别"

    assert "data-conversation-saved" in post(client, path, text="", images=[image]).text
    saved = client.get(path).json()
    assert saved["title"] == "图片对话"
    assert saved["messages"][0]["parts"] == [
        {
            "type": "file",
            "mediaType": "image/png",
            "url": f"data:image/png;base64,{image.data}",
        }
    ]
    with client.app.state.model_service.storage.edit() as state:
        state["deepseek"]["models"].append({"id": "text", "supports_images": False})
    assert (
        client.put(
            path + "/model", json={"provider": "deepseek", "model": "text"}
        ).status_code
        == 400
    )
    assert "data-conversation-saved" in post(client, path, "u2").text
    assert received == [[base64.b64decode(image.data)]] * 2


@pytest.mark.parametrize(
    "format,media_type", [("PNG", "image/png"), ("WEBP", "image/webp")]
)
def test_animated_images_rejected(format, media_type):
    out = BytesIO()
    frames = [Image.new("RGB", (8, 8), color) for color in ("white", "black")]
    frames[0].save(
        out, format=format, save_all=True, append_images=frames[1:], duration=100
    )
    with pytest.raises(ValidationError):
        MessageImage(
            data=base64.b64encode(out.getvalue()).decode(), media_type=media_type
        )


def test_pixel_limit_rejected_even_when_file_is_small():
    out = BytesIO()
    Image.new("1", (4001, 4000)).save(out, format="PNG")
    assert len(out.getvalue()) < 2 * 1024 * 1024
    with pytest.raises(ValidationError):
        MessageImage(
            data=base64.b64encode(out.getvalue()).decode(), media_type="image/png"
        )


@pytest.mark.parametrize("truncated", [False, True])
def test_jpeg_must_decode_completely(truncated):
    out = BytesIO()
    Image.new("RGB", (32, 32), "white").save(out, format="JPEG")
    data = out.getvalue()[:-10] if truncated else out.getvalue()
    if truncated:
        with pytest.raises(ValidationError):
            MessageImage(data=base64.b64encode(data).decode(), media_type="image/jpeg")
    else:
        MessageImage(data=base64.b64encode(data).decode(), media_type="image/jpeg")
