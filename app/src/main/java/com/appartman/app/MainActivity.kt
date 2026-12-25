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
    private lateinit var workspaceManager: WorkspaceManager
    private lateinit var sessionVerifier: SessionVerifier
    private lateinit var appBridge: AppBridge
    private lateinit var installationId: String
    private var pendingFolderCallback: String? = null
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val notifications by lazy { OperationNotifications(this) }
    private val pendingEvents = linkedSetOf<String>()
    private val permissionRequest = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) pendingEvents.forEach(notifications::post)
        pendingEvents.clear()
    }

    internal fun operationEvent(event: String) {
        if (event == "test" && !notifications.enabled() &&
            (!notifications.needsPermission() || getSharedPreferences("operation_notifications", MODE_PRIVATE).getBoolean("asked", false))) {
            notifications.openSettings()
            return
        }
        if (!notifications.needsPermission()) {
            notifications.post(event)
            return
        }
        if (pendingEvents.isNotEmpty()) { pendingEvents.add(event); return }
        val prefs = getSharedPreferences("operation_notifications", MODE_PRIVATE)
        if (!prefs.getBoolean("asked", false) && !isFinishing && !isDestroyed) {
            pendingEvents.add(event)
            prefs.edit().putBoolean("asked", true).apply()
            permissionRequest.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
    }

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

    internal val pendingNews = java.util.concurrent.atomic.AtomicReference("")

    private fun readNews(intent: Intent) {
        val id = intent.getStringExtra("news") ?: return
        if (runCatching { java.util.UUID.fromString(id).toString() }.getOrNull() != id) return
        intent.removeExtra("news")
        pendingNews.set(id)
        if (::webView.isInitialized) webView.evaluateJavascript("window.APNews?.check()", null)
    }

    override fun onResume() {
        super.onResume()
        // WebView can keep focus while the Activity is in the background.
        if (::webView.isInitialized) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('appartman-resume'))", null)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        readNews(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        readNews(intent)
        notifications.createChannel()
        WindowCompat.setDecorFitsSystemWindows(window, true)
        // 3.3.0: Uygulama açılışında hiçbir eski/ortak çalışma alanı otomatik etkinleştirilmez.
        val installationPrefs = getSharedPreferences("appartman_installation_v1", MODE_PRIVATE)
        installationId = installationPrefs.getString("installation_id", null)
            ?: java.util.UUID.randomUUID().toString().also {
                installationPrefs.edit().putString("installation_id", it).apply()
            }
        workspaceManager = WorkspaceManager(this)
        workspaceManager.lockWorkspace()
        sessionVerifier = SessionVerifier(this, workspaceManager)
        backupManager = BackupManager(this, workspaceManager)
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
        appBridge = AppBridge(
            this, backupManager, workspaceManager, sessionVerifier, installationId,
            { id -> pendingFolderCallback = id; folderPicker.launch(null) }, { finish() }
        )
        webView.addJavascriptInterface(appBridge, "AppartmanBridge")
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
                getInstallationId:()=>b.getInstallationId(),
                verifyAccountWorkspace:(token,userId,buildingId,localBuildingNo)=>call('verifyAccountWorkspace',token,userId,buildingId,localBuildingNo),
                activateGuestWorkspace:(localBuildingNo)=>call('activateGuestWorkspace',localBuildingNo),
                lockWorkspace:()=>call('lockWorkspace'),
                endLocalSession:()=>call('endLocalSession'),
                resetApplication:scopes=>call('resetApplication',scopes),
                prepareAccountDeletion:(token,receipt,scopes)=>call('prepareAccountDeletion',token,receipt,scopes),
                pendingAccountDeletion:()=>call('pendingAccountDeletion'),
                finishAccountDeletion:receipt=>call('finishAccountDeletion',receipt),
                acknowledgeAccountDeletion:receipt=>call('acknowledgeAccountDeletion',receipt),
                validateBackupWorkspace:json=>call('validateBackupWorkspace',json),
                hasBackupFolderAccess:()=>b.hasBackupFolderAccess(),
                chooseBackupFolder:()=>call('chooseBackupFolder'),

                savePrivateDocument:(docId,data,folder,name)=>call('savePrivateDocument',docId,data,folder,name),
                saveSyncedDocument:(docId,data)=>call('saveSyncedDocument',docId,data),
                readPrivateDocument:(docId,mime)=>call('readPrivateDocument',docId,mime),
                ensureAppFolders:()=>call('ensureAppFolders'),
                clearAppDataFiles:()=>call('clearAppDataFiles'),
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
                shareTransferCode:t=>call('shareTransferCode',t),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(s,n,t,f)=>call('saveSvgPdfAndOpen',s,n,t,f||'Dökümler'),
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

    // Fallback for a document loaded without the injected facade.
    private fun installNativeFacade() {
        if (!::webView.isInitialized) return
        val script = """
            (function(){
              const b=window.AppartmanBridge;
              if(!b){console.error('APPartman: AppartmanBridge Android arayüzü bulunamadı.');return;}
              // Replacing the resolver would orphan calls started during DOMContentLoaded.
              if(window.AppartmanBackup?.isAndroid && window.__APPartmanNativeResolve)return;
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
                getInstallationId:()=>b.getInstallationId(),
                verifyAccountWorkspace:(token,userId,buildingId,localBuildingNo)=>call('verifyAccountWorkspace',token,userId,buildingId,localBuildingNo),
                activateGuestWorkspace:(localBuildingNo)=>call('activateGuestWorkspace',localBuildingNo),
                lockWorkspace:()=>call('lockWorkspace'),
                endLocalSession:()=>call('endLocalSession'),
                resetApplication:scopes=>call('resetApplication',scopes),
                prepareAccountDeletion:(token,receipt,scopes)=>call('prepareAccountDeletion',token,receipt,scopes),
                pendingAccountDeletion:()=>call('pendingAccountDeletion'),
                finishAccountDeletion:receipt=>call('finishAccountDeletion',receipt),
                acknowledgeAccountDeletion:receipt=>call('acknowledgeAccountDeletion',receipt),
                validateBackupWorkspace:json=>call('validateBackupWorkspace',json),
                hasBackupFolderAccess:()=>b.hasBackupFolderAccess(),
                chooseBackupFolder:()=>call('chooseBackupFolder'),

                savePrivateDocument:(docId,data,folder,name)=>call('savePrivateDocument',docId,data,folder,name),
                saveSyncedDocument:(docId,data)=>call('saveSyncedDocument',docId,data),
                readPrivateDocument:(docId,mime)=>call('readPrivateDocument',docId,mime),
                ensureAppFolders:()=>call('ensureAppFolders'),
                clearAppDataFiles:()=>call('clearAppDataFiles'),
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
                shareTransferCode:t=>call('shareTransferCode',t),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(svg,n,t,f)=>call('saveSvgPdfAndOpen',svg,n,t,f||'Dökümler'),
                saveImagePdfAndOpen:(d,n,t,f)=>call('saveImagePdfAndOpen',d,n,t,f)
              };
              const pdfExport=(svg,n,t,f)=>call('saveSvgPdfAndOpen',svg,n,t,f);
              window.__APPartmanPdfExport=pdfExport;
              window.AppartmanNative={exitApp:()=>b.exitApp(),saveSvgPdfAndOpen:pdfExport};
              console.info('APPartman: Android köprüsü yüklendi; PDF=',typeof window.AppartmanBackup.saveSvgPdfAndOpen);
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    internal fun createPdfFromSvg(id: String, svg: String, fileName: String, title: String, folderName: String = "Dökümler") {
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
            // Render WebView must remain outside the visible app viewport.
            // Direct View.draw(bitmapCanvas) still renders content; translation only affects on-screen placement.
            renderer.translationX = -renderWidthPx.toFloat() - 32f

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
                                                            val pageTop = index * pageContentHeight
                                                            val sliceHeight = minOf(pageContentHeight, heightPx - pageTop).coerceAtLeast(1)
                                                            val bitmap = android.graphics.Bitmap.createBitmap(renderWidthPx, sliceHeight, android.graphics.Bitmap.Config.ARGB_8888)
                                                            try {
                                                                val bitmapCanvas = android.graphics.Canvas(bitmap)
                                                                bitmapCanvas.drawColor(Color.WHITE)
                                                                bitmapCanvas.save()
                                                                bitmapCanvas.translate(0f, -pageTop.toFloat())
                                                                renderer.draw(bitmapCanvas)
                                                                bitmapCanvas.restore()
                                                                var visibleInk = false
                                                                val step = 12
                                                                loop@ for (y in 0 until sliceHeight step step) {
                                                                    for (x in 0 until renderWidthPx step step) {
                                                                        val c = bitmap.getPixel(x, y)
                                                                        if (android.graphics.Color.red(c) < 245 || android.graphics.Color.green(c) < 245 || android.graphics.Color.blue(c) < 245) {
                                                                            visibleInk = true
                                                                            break@loop
                                                                        }
                                                                    }
                                                                }
                                                                require(visibleInk) { "PDF çizimi boş görünüyor; belge kaydedilmedi." }
                                                                page.canvas.save()
                                                                page.canvas.scale(scale, scale)
                                                                page.canvas.drawBitmap(bitmap, 0f, 0f, null)
                                                                page.canvas.restore()
                                                            } finally { bitmap.recycle() }
                                                            pdf.finishPage(page)
                                                        }
                                                        val safeName = fileName.substringAfterLast('/').substringAfterLast('\\').let { if (it.endsWith(".pdf", true)) it else "$it.pdf" }
                                                        val uri = backupManager.writePublicFile(folderName, safeName, "application/pdf") { output ->
                                                            pdf.writeTo(output)
                                                        }
                                                        var opened = false
                                                        try { backupManager.openFile(uri, "application/pdf", title); opened = true }
                                                        catch (openError: Exception) { android.util.Log.w("APPartmanPDF", "PDF kaydedildi ancak açılamadı", openError) }
                                                        finish(value = """{"saved":true,"opened":$opened,"fileName":${JSONObject.quote(safeName)},"pages":$pageCount}""")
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
                val rawName = fileName.substringAfterLast('/').substringAfterLast('\\')
                val safeName = if (rawName.endsWith(".pdf", true)) rawName else rawName + ".pdf"
                val uri = backupManager.writePublicFile(folderName, safeName, "application/pdf") { output ->
                    document.writeTo(output)
                }
                backupManager.openFile(uri, "application/pdf", title)
                val result = JSONObject().put("saved", true).put("opened", true).put("folder", folderName).put("fileName", safeName)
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
        if (::appBridge.isInitialized) appBridge.close()
        if (::webView.isInitialized) { webView.removeJavascriptInterface("AppartmanBridge"); webView.destroy() }
        super.onDestroy()
    }
}
