package com.appartman.app

import androidx.activity.ComponentActivity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.graphics.Color
import android.graphics.pdf.PdfDocument
import android.view.View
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
        setContentView(webView)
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
                shareDataUrl:(d,n,t)=>call('shareDataUrl',d,n,t),
                openDocumentAndView:(d,n,t,m)=>call('openDocumentAndView',d,n,t,m),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(s,n,t)=>call('saveSvgPdfAndOpen',s,n,t)
              };
              const pdfExport=(s,n,t)=>call('saveSvgPdfAndOpen',s,n,t);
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
                shareDataUrl:(d,n,t)=>call('shareDataUrl',d,n,t),
                openDocumentAndView:(d,n,t,m)=>call('openDocumentAndView',d,n,t,m),
                copyText:t=>call('copyText',t),
                saveSvgPdfAndOpen:(svg,n,t)=>call('saveSvgPdfAndOpen',svg,n,t)
              };
              const pdfExport=(svg,n,t)=>call('saveSvgPdfAndOpen',svg,n,t);
              window.__APPartmanPdfExport=pdfExport;
              window.AppartmanNative={exitApp:()=>b.exitApp(),saveSvgPdfAndOpen:pdfExport};
              console.info('APPartman: Android köprüsü yüklendi; PDF=',typeof window.AppartmanBackup.saveSvgPdfAndOpen);
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    internal fun createPdfFromSvg(id: String, svg: String, fileName: String, title: String) {
        runOnUiThread {
            val renderer = WebView(this)
            renderer.settings.javaScriptEnabled = false
            renderer.setBackgroundColor(Color.WHITE)
            val safeSvg = svg.replace(Regex("(?i)<script[\\s\\S]*?</script>"), "")
            val html = """<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;background:#fff;width:100%;}svg{display:block;width:100%;height:auto;}</style></head><body>$safeSvg</body></html>"""
            renderer.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    renderer.post {
                        try {
                            val widthPx = 794
                            renderer.measure(View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
                            val contentHeight = renderer.contentHeight.coerceAtLeast(renderer.measuredHeight).coerceAtLeast(100)
                            val heightPx = (contentHeight * renderer.scale).toInt().coerceAtLeast(100)
                            renderer.layout(0, 0, widthPx, heightPx)
                            val pdf = PdfDocument()
                            val pageWidth = 595
                            val pageHeight = 842
                            val scale = pageWidth.toFloat() / widthPx.toFloat()
                            val pageContentHeight = (pageHeight / scale).toInt()
                            val pageCount = ((heightPx + pageContentHeight - 1) / pageContentHeight).coerceAtLeast(1)
                            for (index in 0 until pageCount) {
                                val page = pdf.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, index + 1).create())
                                page.canvas.drawColor(Color.WHITE)
                                page.canvas.save()
                                page.canvas.scale(scale, scale)
                                page.canvas.translate(0f, -(index * pageContentHeight).toFloat())
                                renderer.draw(page.canvas)
                                page.canvas.restore()
                                pdf.finishPage(page)
                            }
                            val output = java.io.ByteArrayOutputStream()
                            pdf.writeTo(output)
                            pdf.close()
                            val safeName = fileName.substringAfterLast('/').substringAfterLast('\\').let { if (it.endsWith(".pdf", true)) it else it + ".pdf" }
                            val bytes = output.toByteArray()
                            backupManager.writePublicFile("Belgeler", safeName, "application/pdf", bytes)
                            val uri = backupManager.writeShareCache(safeName, bytes, "application/pdf")
                            renderer.destroy()
                            backupManager.openFile(uri, "application/pdf", title)
                            windowResolve(JSONObject.quote(id), "{\"saved\":true,\"opened\":true,\"fileName\":${JSONObject.quote(safeName)}}", "null")
                        } catch (e: Exception) {
                            renderer.destroy()
                            windowResolve(JSONObject.quote(id), "null", JSONObject.quote(e.message ?: "PDF oluşturulamadı."))
                        }
                    }
                }
            }
            renderer.loadDataWithBaseURL("file:///android_asset/", html, "text/html", "UTF-8", null)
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
