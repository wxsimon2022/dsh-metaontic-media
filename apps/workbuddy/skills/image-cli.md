## 独立技能的生图入口

仅实际生图需要此入口。纯写作、配图方案和提示词不运行脚本。使用本技能自带的 image_generate 脚本。在本技能根目录用 Node.js 22 执行 `node scripts/image-generate.mjs`，通过标准输入传入单个 JSON 对象，使用安全的数据传递方式，禁止把提示词拼进 shell 命令。标准输出为一个 JSON 结果。调用失败后禁止自动重复提交。

输入示例：

```json
{
  "prompt": "清晨木桌上的一枚蜜瓜，侧光，纪实摄影",
  "aspectRatio": "16:9",
  "purpose": "cover",
  "count": 1
}
```

脚本读取本机进程环境变量 `METAONTIC_API_KEY`。不要在对话中读取或回显密钥，不让用户把密钥发到聊天窗口。遇到 CONFIG_MISSING 时引导用户在本机安全配置环境变量并重启技能进程。无法运行时保留原文、配图方案和提示词，明确说明未取得图片。
