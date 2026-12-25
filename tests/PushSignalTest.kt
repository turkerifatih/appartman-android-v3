package com.appartman.app

fun main() {
    val sender = "927903851186"
    val wake = mapOf("event" to "news_changed")
    check(PushSignal.decode(sender, wake, false) == PushSignal.NEWS)
    val ping = mapOf("event" to "ap_test_ping_v1")
    check(PushSignal.decode(sender, ping, false) == null)
    check(PushSignal.decode(sender, ping + ("probe" to "bad"), false) == null)
    check(PushSignal.decode(sender, ping + ("probe" to java.util.UUID.randomUUID().toString()), false) == PushSignal.PING)
    check(PushSignal.decode(sender, wake, true) == null)
    check(PushSignal.decode(null, wake, false) == null)
    check(PushSignal.decode("wrong", wake, false) == null)
    check(PushSignal.decode(sender, wake + ("body" to "message"), false) == null)
    check(PushSignal.decode(sender, emptyMap(), false) == null)
    check(PushSignal.decode(sender, mapOf("event" to "unexpected"), false) == null)
    println("PASS FCM signal validation and routing")
}
