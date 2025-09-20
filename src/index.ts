import { Hono } from 'hono'
import { R2Bucket } from '@cloudflare/workers-types'
import { GoogleGenAI } from '@google/genai'
import mime from 'mime'

type Bindings = {
  MY_BUCKET: R2Bucket
  GEMINI_API_KEY: string
  ALLOWED_ORIGINS?: string
}

const app = new Hono<{ Bindings: Bindings }>()

// CORS middleware using env-configured allowlist
app.use('*', async (c, next) => {
  const originsEnv = (c.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
  const origin = c.req.header('Origin') || ''
  const isAllowed = originsEnv.includes(origin)

  if (c.req.method === 'OPTIONS') {
    const reqHeaders = c.req.header('Access-Control-Request-Headers') || ''
    return c.body(null, 204, {
      'Access-Control-Allow-Origin': isAllowed ? origin : 'null',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': reqHeaders || 'Content-Type, Authorization',
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    })
  }

  await next()

  c.header('Access-Control-Allow-Origin', isAllowed ? origin : 'null')
  c.header('Access-Control-Allow-Credentials', 'true')
  c.header('Vary', 'Origin')
})

async function generateAndSaveImage(
  idea: string,
  apiKey: string,
  bucket: R2Bucket
): Promise<{ success: boolean; imageUrl?: string; error?: string }> {
  try {
    const ai = new GoogleGenAI({
      apiKey,
    })

    const config = {
      responseModalities: ['IMAGE', 'TEXT'],
    }

    const model = 'gemini-2.5-flash-image-preview'
    const contents = [
      {
        role: 'user' as const,
        parts: [
          {
            text: `Assuming you actually created a project based on the ${idea} idea at the hackathon, please generate an image.`,
          },
        ],
      },
    ]

    const response = await ai.models.generateContentStream({
      model,
      config,
      contents,
    })

    let imageGenerated = false
    let imageUrl = ''

    for await (const chunk of response) {
      if (!chunk.candidates || !chunk.candidates[0].content || !chunk.candidates[0].content.parts) {
        continue
      }

      if (chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData) {
        const inlineData = chunk.candidates[0].content.parts[0].inlineData
        const fileExtension = mime.getExtension(inlineData.mimeType || '') || 'png'
        const binaryString = atob(inlineData.data || '')
        const buffer = new Uint8Array(binaryString.length)
        for (let i = 0; i < binaryString.length; i++) {
          buffer[i] = binaryString.charCodeAt(i)
        }


        const timestamp = Date.now()
        const randomId = Math.random().toString(36).substring(2, 15)
        const fileName = `generated-${timestamp}-${randomId}.${fileExtension}`
        const key = `images/${fileName}`

        console.log(`Attempting to save image: ${key}, size: ${buffer.length} bytes, contentType: ${inlineData.mimeType}`)

        try {
          const result = await bucket.put(key, buffer, {
            httpMetadata: {
              contentType: inlineData.mimeType || 'image/png',
            },
          })

          console.log(`Successfully saved to R2: ${key}`, result)

          // 公開URLを生成
          imageUrl = `https://pub-6267862dac6d4c4eb2b79cc1f4d5d3f5.r2.dev/${key}`
          imageGenerated = true
          break
        } catch (r2Error) {
          console.error(`R2 save error for ${key}:`, r2Error)
          return { success: false, error: `R2への保存に失敗しました: ${r2Error}` }
        }
      }
    }

    if (!imageGenerated) {
      return { success: false, error: '画像の生成に失敗しました' }
    }

    return { success: true, imageUrl }
  } catch (error) {
    console.error('画像生成エラー:', error)
    return { success: false, error: `画像生成中にエラーが発生しました: ${error}` }
  }
}

app.post('/create', async (c) => {
  try {
    const bucket = c.env.MY_BUCKET
    const apiKey = c.env.GEMINI_API_KEY

    if (!apiKey) {
      return c.json({ error: 'GEMINI_API_KEYが設定されていません' }, 500)
    }

    if (!bucket) {
      return c.json({ error: 'R2バケットが設定されていません' }, 500)
    }

    console.log('R2 bucket available:', !!bucket)

    const body = await c.req.json()
    const { idea } = body

    if (!idea || typeof idea !== 'string') {
      return c.json({ error: 'アイデア（idea）が必要です' }, 400)
    }

    const result = await generateAndSaveImage(idea, apiKey, bucket)

    if (!result.success) {
      return c.json({ error: result.error }, 500)
    }

    return c.json({
      success: true,
      message: '画像が正常に生成されました',
      imageUrl: result.imageUrl,
      idea: idea,
    })
  } catch (error) {
    console.error('API エラー:', error)
    return c.json({ error: 'サーバーエラーが発生しました' }, 500)
  }
})

export default app
