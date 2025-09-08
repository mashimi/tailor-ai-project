require('dotenv').config();
const express = require('express');
const multer = require('multer');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const port = process.env.PORT || 3001;

app.use(cors());
app.use(express.static(__dirname));
app.use('/generated_images', express.static(path.join(__dirname, 'generated_images')));

const storage = multer.memoryStorage();
const upload = multer({ storage });

const genAI = new GoogleGenerativeAI(process.env.API_KEY);

const generatedImagesDir = path.join(__dirname, 'generated_images');
if (!fs.existsSync(generatedImagesDir)){
    fs.mkdirSync(generatedImagesDir);
}

function fileToGenerativePart(buffer, mimeType) {
  return {
    inlineData: {
      data: buffer.toString('base64'),
      mimeType
    },
  };
}

app.post('/analyze', upload.fields([
  { name: 'garment', maxCount: 1 },
  { name: 'person', maxCount: 1 }
]), async (req, res) => {
  if (!req.files || !req.files.garment || !req.files.person) {
    return res.status(400).json({ error: 'Both garment and person photos are required.' });
  }
  
  try {
    const garmentFile = req.files.garment[0];
    const personFile = req.files.person[0];

    const multimodalModel = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

    // The single, focused prompt for image generation
    const imageGenerationPrompt = `
      As a professional fashion designer and tailor, analyze the garment and person in the provided images.
      Digitally alter the garment in the person's image to reflect a perfect fit and professional styling.
      Apply design changes that complement the person's body type and the garment's style.
      The output should be a photorealistic image of the person wearing the perfectly tailored garment.
      Maintain the person's pose and identity.
    `;

    const imageResult = await multimodalModel.generateContent([
        imageGenerationPrompt,
        fileToGenerativePart(garmentFile.buffer, garmentFile.mimetype),
        fileToGenerativePart(personFile.buffer, personFile.mimetype)
    ]);

    let styledImageUrl = null;
    const parts = imageResult.response.candidates[0].content.parts;
    const imagePart = parts.find(part => part.inlineData && part.inlineData.mimeType.startsWith('image/'));

    if (imagePart) {
        const uniqueFilename = `styled_garment_${Date.now()}.png`;
        const imagePath = path.join(generatedImagesDir, uniqueFilename);
        fs.writeFileSync(imagePath, Buffer.from(imagePart.inlineData.data, 'base64'));
        styledImageUrl = `/generated_images/${uniqueFilename}`;
    } else {
        console.log("No image part found in response. Full response structure:", JSON.stringify(imageResult.response, null, 2));
    }

    // Now, we only send the image URL back to the client.
    res.json({ styledImageUrl: styledImageUrl });

  } catch (error) {
    console.error("Full analysis error:", error);
    res.status(500).json({ error: 'Failed to process photos and get a styled image.' });
  }
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
