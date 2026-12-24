package com.appartman.app

/** No text, credentials, building IDs or navigation targets from the transport. */
internal enum class PushSignal {
    PING, NEWS;

    companion object {
        fun decode(sender: String?, data: Map<String, String>, hasNotification: Boolean): PushSignal? {
            if (sender != "927903851186" || hasNotification) return null
            return when (data["event"]) {
                "ap_test_ping_v1" -> PING.takeIf { data.size == 2 && Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}").matches(data["probe"].orEmpty()) }
                "news_changed" -> NEWS.takeIf { data.size == 1 }
                else -> null
            }
        }
    }
}
