package com.appartman.app

import androidx.activity.ComponentActivity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.graphics.Color
import android.graphics.pdf.PdfDocument
import android.view.View
import android.widget.FrameLayout
import android.webkit.ConsoleMessage
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.WindowCompat
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private lateinit var rootLayout: FrameLayout
    private lateinit var backupManager: BackupManager
    private var pendingFolderCallback: String? = null
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        val callback = pendingFolderCallback
        pendingFolderCallback = null
        if (uri != null) {
            try {
                contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                backupManager.setTreeUri(uri)
                callback?.let { resolveJsPromise(it, "true", null) }
            } catch (e: Exception) { callback?.let { resolveJsPromise(it, null, e.message ?: "Klasör izni kaydedilemedi.") } }
        } else callback?.let { resolveJsPromise(it, null, "Klasör seçimi iptal edildi.") }
    }

    private val documentPicker = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        val callback = fileChooserCallback
        fileChooserCallback = null
        callback?.onReceiveValue(uris.toTypedArray())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        backupManager = BackupManager(this)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = true
            settings.allowContentAccess = true
            settings.allowFileAccessFromFileURLs = false
            settings.allowUniversalAccessFromFileURLs = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    installNativeFacade()
                }
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: return false
                    if (scheme in setOf("file", "content", "about", "data")) return false
                    return try {
                        val intent = when (scheme) {
                            "mailto" -> Intent(Intent.ACTION_SENDTO, uri)
                            "http", "https" -> Intent(Intent.ACTION_VIEW, uri)
                            else -> return true
                        }
                        startActivity(intent)
                        true
                    } catch (_: ActivityNotFoundException) {
                        android.widget.Toast.makeText(this@MainActivity, "Bu bağlantıyı açabilecek bir uygulama bulunamadı.", android.widget.Toast.LENGTH_LONG).show()
                        true
                    } catch (e: Exception) {
                        android.widget.Toast.makeText(this@MainActivity, e.message ?: "Bağlantı açılamadı.", android.widget.Toast.LENGTH_LONG).show()
                        true
                    }
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                    android.util.Log.d("APPartmanWeb", "${message.message()} (${message.sourceId()}:${message.lineNumber()})")
                    return true
                }
                override fun onShowFileChooser(view: WebView?, callback: ValueCallback<Array<Uri>>?, params: FileChooserParams?): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    return try { documentPicker.launch(arrayOf("*/*")); true }
                    catch (_: Exception) { fileChooserCallback = null; callback?.onReceiveValue(null); false }
                }
            }
        }
        val bridge = AppBridge(this, backupManager, { id -> pendingFolderCallback = id; folderPicker.launch(null) }, { finish() })
        webView.addJavascriptInterface(bridge, "AppartmanBridge")
        rootLayout = FrameLayout(this).apply {
            clipChildren = false
            clipToPadding = false
            addView(webView, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        setContentView(rootLayout)
        loadAppHtmlWithNativeFacade()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("(function(){try{return window.__appBack?window.__appBack():'0'}catch(e){return '0'}})();") { result ->
                    if (result != "\"1\"" && result != "1") finish()
                }
            }
        })
    }

    private fun loadAppHtmlWithNativeFacade() {
        val source = assets.open("index.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val facade = """
            <script>
            (function(){
              const b=window.AppartmanBridge; if(!b)return;
              let seq=0; const pending={};
              const call=(method,...args)=>new Promise((resolve,reject)=>{
                const id='apv3_'+(++seq); pending[id]={resolve,reject};
                try{b[method](id,...args)}catch(e){delete pending[id];reject(e)}
              });
              window.__APPartmanNativeResolve=(id,value,error)=>{const p=pending[id];if(!p)return;delete pending[id];error?p.reject(new Error(error)):p.resolve(value)};
              window.AppartmanBackup={
                isAndroid:true,
                hasBackupFolderAccess:()=>b.hasBackupFolderAccess(),
                chooseBackupFolder:()=>call('chooseBackupFolder'),
                saveBackup:(j,n)=>call('saveBackup',j,n),
                publishBackup:(j,n)=>call('publishBackup',j,n),
                listBackups:()=>call('listBackups'),
                readBackup:n=>call('readBackup',n),
                saveReceipt:(d,n)=>call('saveReceipt',d,n),
                saveDocument:(d,n)=>call('saveDocument',d,n),
                saveDecisionDocument:(d,n)=>call('saveDecisionDocument',d,n),
                openSavedDocument:(folder,n,t,m)=>call('openSavedDocument',folder,n,t,m),
                shareDataUrl:(d,n,t)=>call('shareDataUrl',d,n,t),
                openDocumentAndView:(d,n,t,m)=>call('openDocumentAndView',d,n,t,m),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(s,n,t,f)=>call('saveSvgPdfAndOpen',s,n,t,f||'Doküman'),
                saveImagePdfAndOpen:(d,n,t,f)=>call('saveImagePdfAndOpen',d,n,t,f||'Makbuzlar')
              };
              const pdfExport=(s,n,t,f)=>call('saveSvgPdfAndOpen',s,n,t,f);
              window.__APPartmanPdfExport=pdfExport;
              window.AppartmanNative={exitApp:()=>b.exitApp(),saveSvgPdfAndOpen:pdfExport};
            })();
            </script>
        """.trimIndent()
        val headMatch = Regex("(?i)<head[^>]*>").find(source)
        val injected = if (headMatch != null) source.replaceRange(headMatch.range, headMatch.value + facade) else facade + source
        webView.loadDataWithBaseURL("file:///android_asset/index.html", injected, "text/html", "UTF-8", null)
    }

    // Reinstall the JavaScript facade after the document is fully loaded.
    private fun installNativeFacade() {
        if (!::webView.isInitialized) return
        val script = """
            (function(){
              const b=window.AppartmanBridge;
              if(!b){console.error('APPartman: AppartmanBridge Android arayüzü bulunamadı.');return;}
              let seq=window.__apv3Seq||0;
              const pending=window.__apv3Pending||(window.__apv3Pending={});
              const call=(method,...args)=>new Promise((resolve,reject)=>{
                const id='apv3_'+(++seq);window.__apv3Seq=seq;pending[id]={resolve,reject};
                try{b[method](id,...args)}catch(e){delete pending[id];reject(e)}
              });
              window.__APPartmanNativeResolve=(id,value,error)=>{
                const p=pending[id];if(!p)return;delete pending[id];
                error?p.reject(new Error(error)):p.resolve(value);
              };
              window.AppartmanBackup={
                isAndroid:true,
                hasBackupFolderAccess:()=>b.hasBackupFolderAccess(),
                chooseBackupFolder:()=>call('chooseBackupFolder'),
                saveBackup:(j,n)=>call('saveBackup',j,n),
                publishBackup:(j,n)=>call('publishBackup',j,n),
                listBackups:()=>call('listBackups'),
                readBackup:n=>call('readBackup',n),
                saveReceipt:(d,n)=>call('saveReceipt',d,n),
                saveDocument:(d,n)=>call('saveDocument',d,n),
                saveDecisionDocument:(d,n)=>call('saveDecisionDocument',d,n),
                openSavedDocument:(folder,n,t,m)=>call('openSavedDocument',folder,n,t,m),
                shareDataUrl:(d,n,t)=>call('shareDataUrl',d,n,t),
                openDocumentAndView:(d,n,t,m)=>call('openDocumentAndView',d,n,t,m),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(svg,n,t,f)=>call('saveSvgPdfAndOpen',svg,n,t,f||'Doküman'),
                saveImagePdfAndOpen:(d,n,t,f)=>call('saveImagePdfAndOpen',d,n,t,f)
              };
              const pdfExport=(svg,n,t,f)=>call('saveSvgPdfAndOpen',svg,n,t,f);
              window.__APPartmanPdfExport=pdfExport;
              window.AppartmanNative={exitApp:()=>b.exitApp(),saveSvgPdfAndOpen:pdfExport};
              if(typeof window.showUnitReportImage==='function'&&!window.__apv3SummaryPdfWrapped){
                window.__apv3SummaryPdfWrapped=true;
                window.showUnitReportImage=async function(svg,fileName,title){
                  if(typeof window.requireAndroidFileAccess==='function' && !(await window.requireAndroidFileAccess())) return;
                  try{
                    const pdfName=String(fileName||'Hesap_Ozeti').replace(/\.(png|jpe?g|webp|pdf)$/i,'')+'.pdf';
                    const result=await window.AppartmanBackup.saveSvgPdfAndOpen(String(svg),pdfName,title||'Bağımsız Bölüm Hesap Özeti','Doküman');
                    if(!result || !result.saved) throw new Error('Hesap özeti PDF olarak kaydedilemedi.');
                    if(typeof window.appToast==='function') window.appToast(pdfName+' Belgeler klasörüne kaydedildi.');
                  }catch(e){if(typeof window.appAlert==='function')window.appAlert(e.message||'Hesap özeti PDF oluşturulamadı.');}
                };
              }
              if(typeof window.generateFileDocumentConfirmed==='function'&&!window.__apv3ExpensePdfWrapped){
                window.__apv3ExpensePdfWrapped=true;
                const originalExpenseDocument=window.generateFileDocumentConfirmed;
                window.generateFileDocumentConfirmed=async function(id,isAuto,previewOnly){
                  const result=await originalExpenseDocument.apply(this,arguments);
                  try{
                    const tx=allTx().find(y=>String(y.id)===String(id));
                    if(!tx || tx.type!=='gider') return result;
                    const real=S.tx.find(y=>String(y.id)===String(id)) || S.pays.find(y=>String(y.id)===String(id));
                    if(!real) throw new Error('Gider işlem kaydı bulunamadı.');
                    let dataUrl=real.receiptImageData;
                    if(!dataUrl && typeof window.__APPartmanReadDocument==='function') dataUrl=await window.__APPartmanReadDocument(real,'receiptImageData');
                    if(!dataUrl) throw new Error('Gider belgesi görseli arşivden okunamadı.');
                    document.getElementById('receiptPreviewOverlay')?.remove();
                    const no=real.receiptDocNo||real.docNo||('Gider_'+id);
                    const pdfName=String(no).replace(/\.(png|jpe?g|webp|pdf)$/i,'')+'.pdf';
                    const saved=await window.AppartmanBackup.saveImagePdfAndOpen(dataUrl,pdfName,'Gider Belgesi · '+no,'Makbuzlar');
                    if(!saved || !saved.saved) throw new Error('Gider belgesi PDF olarak Makbuzlar klasörüne kaydedilemedi.');
                    if(typeof window.appToast==='function') window.appToast(pdfName+' Makbuzlar klasörüne kaydedildi.');
                  }catch(e){if(typeof window.appAlert==='function')window.appAlert(e.message||'Gider belgesi PDF oluşturulamadı.');}
                  return result;
                };
              }
              console.info('APPartman: Android köprüsü yüklendi; PDF=',typeof window.AppartmanBackup.saveSvgPdfAndOpen);
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    internal fun createPdfFromSvg(id: String, svg: String, fileName: String, title: String, folderName: String = "Belgeler") {
        runOnUiThread {
            val renderer = WebView(this)
            val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
            var completed = false
            var timeout: Runnable? = null
            val renderWidthPx = 794
            renderer.apply {
                // PDF çiziminde View alpha değeri çıktıya da uygulanır.
                // 0.01f kullanılması PDF içeriğini neredeyse tamamen şeffaf yapıyordu.
                alpha = 1f
                setLayerType(View.LAYER_TYPE_SOFTWARE, null)
                isClickable = false
                isFocusable = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                setBackgroundColor(Color.WHITE)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = false
                settings.loadsImagesAutomatically = true
                settings.allowFileAccess = true
            }
            rootLayout.addView(renderer, FrameLayout.LayoutParams(renderWidthPx, FrameLayout.LayoutParams.WRAP_CONTENT))

            fun finish(value: String = "null", error: String? = null) {
                if (completed) return
                completed = true
                timeout?.let(mainHandler::removeCallbacks)
                try { renderer.stopLoading(); rootLayout.removeView(renderer); renderer.destroy() } catch (_: Exception) {}
                windowResolve(JSONObject.quote(id), value, error?.let(JSONObject::quote) ?: "null")
            }
            timeout = Runnable { finish(error = "PDF sayfası 25 saniye içinde hazırlanamadı. Lütfen tekrar deneyin.") }
            mainHandler.postDelayed(timeout!!, 25_000L)

            try {
                val safeSvg = svg.replace(Regex("(?i)<script[\\s\\S]*?</script>"), "")
                require(safeSvg.contains("<svg", ignoreCase = true)) { "PDF içeriğinde SVG belgesi bulunamadı." }
                val html = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;background:#fff;width:100%;}svg{display:block;width:100%;height:auto;}</style></head><body>$safeSvg</body></html>"""
                renderer.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, url: String?) {
                        super.onPageFinished(view, url)
                        if (completed) return
                        renderer.postVisualStateCallback(System.nanoTime(), object : WebView.VisualStateCallback() {
                            override fun onComplete(requestId: Long) {
                                if (completed) return
                                renderer.evaluateJavascript("(function(){return Math.max(document.documentElement.scrollHeight,document.body.scrollHeight,document.documentElement.offsetHeight,document.body.offsetHeight);})()") { heightResult ->
                                    if (completed) return@evaluateJavascript
                                    try {
                                        val cssHeight = heightResult?.trim()?.trim('"')?.toFloatOrNull() ?: renderer.contentHeight.toFloat()
                                        val heightPx = (cssHeight * renderer.scale).toInt().coerceAtLeast(100)
                                        require(heightPx < 100_000) { "PDF sayfa yüksekliği geçersiz: $heightPx px" }
                                        renderer.measure(View.MeasureSpec.makeMeasureSpec(renderWidthPx, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY))
                                        renderer.layout(0, 0, renderWidthPx, heightPx)
                                        renderer.layoutParams = FrameLayout.LayoutParams(renderWidthPx, heightPx)
                                        renderer.requestLayout(); renderer.invalidate()
                                        renderer.postVisualStateCallback(System.nanoTime(), object : WebView.VisualStateCallback() {
                                            override fun onComplete(requestId: Long) {
                                                if (completed) return
                                                try {
                                                    val pdf = PdfDocument()
                                                    try {
                                                        val pageWidth = 595; val pageHeight = 842
                                                        val scale = pageWidth.toFloat() / renderWidthPx.toFloat()
                                                        val pageContentHeight = (pageHeight / scale).toInt().coerceAtLeast(1)
                                                        val pageCount = ((heightPx + pageContentHeight - 1) / pageContentHeight).coerceIn(1, 100)
                                                        for (index in 0 until pageCount) {
                                                            val page = pdf.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, index + 1).create())
                                                            page.canvas.drawColor(Color.WHITE)
                                                            val bitmap = android.graphics.Bitmap.createBitmap(renderWidthPx, heightPx, android.graphics.Bitmap.Config.ARGB_8888)
                                                            try {
                                                                val bitmapCanvas = android.graphics.Canvas(bitmap)
                                                                bitmapCanvas.drawColor(Color.WHITE)
                                                                renderer.draw(bitmapCanvas)
                                                                var visibleInk = false
                                                                for (y in intArrayOf(heightPx / 4, heightPx / 2, heightPx * 3 / 4)) {
                                                                    for (x in intArrayOf(renderWidthPx / 4, renderWidthPx / 2, renderWidthPx * 3 / 4)) {
                                                                        val c = bitmap.getPixel(x.coerceIn(0, renderWidthPx - 1), y.coerceIn(0, heightPx - 1))
                                                                        if (android.graphics.Color.red(c) < 245 || android.graphics.Color.green(c) < 245 || android.graphics.Color.blue(c) < 245) visibleInk = true
                                                                    }
                                                                }
                                                                require(visibleInk) { "PDF çizimi boş görünüyor; belge kaydedilmedi." }
                                                                page.canvas.save()
                                                                page.canvas.scale(scale, scale)
                                                                page.canvas.drawBitmap(bitmap, 0f, -(index * pageContentHeight).toFloat(), null)
                                                                page.canvas.restore()
                                                            } finally { bitmap.recycle() }
                                                            pdf.finishPage(page)
                                                        }
                                                        val output = java.io.ByteArrayOutputStream(); pdf.writeTo(output)
                                                        val bytes = output.toByteArray()
                                                        require(bytes.size > 500) { "PDF dosyası boş oluşturuldu." }
                                                        val safeName = fileName.substringAfterLast('/').substringAfterLast('\\').let { if (it.endsWith(".pdf", true)) it else "$it.pdf" }
                                                        val uri = backupManager.writePublicFile(folderName, safeName, "application/pdf", bytes)
                                                        var opened = false
                                                        try { backupManager.openFile(uri, "application/pdf", title); opened = true }
                                                        catch (openError: Exception) { android.util.Log.w("APPartmanPDF", "PDF kaydedildi ancak açılamadı", openError) }
                                                        finish(value = """{"saved":true,"opened":$opened,"fileName":${JSONObject.quote(safeName)},"bytes":${bytes.size},"pages":$pageCount}""")
                                                    } finally { pdf.close() }
                                                } catch (e: Exception) {
                                                    android.util.Log.e("APPartmanPDF", "PDF çizim/kayıt işlemi başarısız", e)
                                                    finish(error = e.message ?: "PDF oluşturulamadı.")
                                                }
                                            }
                                        })
                                    } catch (e: Exception) { android.util.Log.e("APPartmanPDF", "PDF ölçüm işlemi başarısız", e); finish(error = e.message ?: "PDF içeriği ölçülemedi.") }
                                }
                            }
                        })
                    }
                    override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: android.webkit.WebResourceError?) {
                        super.onReceivedError(view, request, error)
                        if (request?.isForMainFrame == true) finish(error = "PDF sayfası yüklenemedi: ${error?.description ?: "bilinmeyen WebView hatası"}")
                    }
                }
                renderer.loadDataWithBaseURL("file:///android_asset/", html, "text/html", "UTF-8", null)
            } catch (e: Exception) { finish(error = e.message ?: "PDF hazırlığı başlatılamadı.") }
        }
    }
    internal fun createPdfFromImage(id: String, dataUrl: String, fileName: String, title: String, folderName: String = "Makbuzlar") {
        runOnUiThread {
            var bitmap: android.graphics.Bitmap? = null
            var pdf: PdfDocument? = null
            try {
                val comma = dataUrl.indexOf(',')
                require(dataUrl.startsWith("data:image/") && comma > 0) { "Gider belgesi görsel verisi geçersiz." }
                val raw = android.util.Base64.decode(dataUrl.substring(comma + 1), android.util.Base64.DEFAULT)
                val image = android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size) ?: error("Gider belgesi görseli okunamadı.")
                bitmap = image
                val pageWidth = 595
                val pageHeight = 842
                val margin = 24f
                val scale = minOf((pageWidth - margin * 2) / image.width.toFloat(), (pageHeight - margin * 2) / image.height.toFloat())
                val drawWidth = image.width * scale
                val drawHeight = image.height * scale
                val left = (pageWidth - drawWidth) / 2f
                val top = (pageHeight - drawHeight) / 2f
                val document = PdfDocument()
                pdf = document
                val page = document.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, 1).create())
                page.canvas.drawColor(Color.WHITE)
                val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG or android.graphics.Paint.FILTER_BITMAP_FLAG)
                page.canvas.drawBitmap(image, null, android.graphics.RectF(left, top, left + drawWidth, top + drawHeight), paint)
                document.finishPage(page)
                val output = java.io.ByteArrayOutputStream()
                document.writeTo(output)
                val bytes = output.toByteArray()
                require(bytes.size > 500) { "Gider belgesi PDF dosyası boş oluşturuldu." }
                val rawName = fileName.substringAfterLast('/').substringAfterLast('\\')
                val safeName = if (rawName.endsWith(".pdf", true)) rawName else rawName + ".pdf"
                val uri = backupManager.writePublicFile(folderName, safeName, "application/pdf", bytes)
                backupManager.openFile(uri, "application/pdf", title)
                val result = JSONObject().put("saved", true).put("opened", true).put("folder", folderName).put("fileName", safeName).put("bytes", bytes.size)
                windowResolve(JSONObject.quote(id), result.toString(), "null")
            } catch (e: Exception) {
                android.util.Log.e("APPartmanPDF", "Gider belgesi PDF oluşturma/kayıt başarısız", e)
                windowResolve(JSONObject.quote(id), "null", JSONObject.quote(e.message ?: "Gider belgesi PDF oluşturulamadı."))
            } finally {
                try { pdf?.close() } catch (_: Exception) {}
                try { bitmap?.recycle() } catch (_: Exception) {}
            }
        }
    }
    internal fun windowResolve(idJs: String, valueJs: String, errorJs: String) {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript("window.__APPartmanNativeResolve&&window.__APPartmanNativeResolve($idJs,$valueJs,$errorJs);", null)
    }

    private fun resolveJsPromise(id: String, value: String?, error: String?) {
        val safeId = JSONObject.quote(id)
        val safeValue = value ?: "null"
        val safeError = error?.let(JSONObject::quote) ?: "null"
        webView.post { windowResolve(safeId, safeValue, safeError) }
    }

    override fun onDestroy() {
        if (::webView.isInitialized) { webView.removeJavascriptInterface("AppartmanBridge"); webView.destroy() }
        super.onDestroy()
    }
}
