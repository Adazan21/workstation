@echo off
rem Fetches the speech model again if app\ear\model is ever lost (71 MB), and checks that it is the one that was reviewed.
setlocal & set M=%~dp0app\ear\model& set B=https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06/resolve/main
if not exist "%M%" mkdir "%M%"
for %%f in (encoder.onnx decoder.onnx joiner.onnx tokens.txt) do curl -fL -o "%M%\%%f" %B%/%%f
certutil -hashfile "%M%\encoder.onnx" SHA256 | findstr /i d4881c57449d581e0770fd53fa66c2fdc6cd167d92ece7c715e603defc96d9d4 >nul && echo Speech model is right. || echo WARNING: this is not the reviewed speech model. Delete app\ear\model.
