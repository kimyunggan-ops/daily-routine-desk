package com.dailyroutine.healthbridge

import android.content.ClipData
import android.content.ClipboardManager
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.time.Instant
import kotlin.math.roundToInt

class MainActivity : ComponentActivity() {
    private val steps = HealthPermission.getReadPermission(StepsRecord::class)
    private val distance = HealthPermission.getReadPermission(DistanceRecord::class)
    private val sleep = HealthPermission.getReadPermission(SleepSessionRecord::class)
    private val weight = HealthPermission.getReadPermission(WeightRecord::class)
    private val permissions = setOf(steps, distance, sleep, weight)
    private lateinit var output: TextView
    private lateinit var copy: Button
    private lateinit var read: Button
    private var json: String? = null
    private val requestPermissions = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
        output.text = if (granted.isEmpty()) "권한이 없어서 읽을 수 없습니다." else "권한 확인 완료. 읽기 버튼을 누르세요."
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 80, 32, 40) }
        val title = TextView(this).apply { text = "Daily Routine · 건강 연결"; textSize = 24f }
        val note = TextView(this).apply { text = "삼성 헬스에서 Health Connect 데이터 공유를 허용하세요. 이 앱은 최근 14일간의 걸음, 거리, 수면, 체중만 읽고 직접 복사할 때만 전달합니다. 자동 전송이나 인터넷 접근은 없습니다." }
        val grant = Button(this).apply { text = "읽기 권한 설정"; setOnClickListener { if (available()) requestPermissions.launch(permissions) } }
        read = Button(this).apply { text = "최근 14일 읽기"; setOnClickListener { collect() } }
        copy = Button(this).apply { text = "JSON 복사"; isEnabled = false; setOnClickListener {
            json?.let { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Health Connect daily summary", it)); output.text = "복사했습니다. Personal Hub 건강 데이터 입력란에 붙여넣으세요." }
        } }
        output = TextView(this).apply { text = "준비"; setTextIsSelectable(true) }
        listOf<View>(title,note,grant,read,copy,output).forEach { layout.addView(it) }
        setContentView(ScrollView(this).apply { addView(layout) })
    }
    private fun available(): Boolean {
        val ok = HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE
        if (!ok) output.text = "Health Connect를 사용할 수 없습니다. 기기 설정 또는 앱 업데이트를 확인하세요."
        return ok
    }
    private fun collect() {
        if (!available()) return
        read.isEnabled = false; copy.isEnabled = false; json = null
        lifecycleScope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(this@MainActivity)
                val granted = client.permissionController.getGrantedPermissions()
                if (permissions.intersect(granted).isEmpty()) { output.text = "먼저 읽기 권한을 허용하세요."; return@launch }
                val zone = ZoneId.systemDefault()
                val today = LocalDate.now(zone)
                val result = JSONArray()
                for (offset in 13 downTo 0) {
                    val date = today.minusDays(offset.toLong())
                    val start = date.atStartOfDay(zone).toInstant()
                    val end = minOf(date.plusDays(1).atStartOfDay(zone).toInstant(), Instant.now())
                    if (!end.isAfter(start)) continue
                    val range = TimeRangeFilter.between(start,end)
                    val row = JSONObject().put("date",date.toString())
                    val s = if (steps in granted) client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL),range))[StepsRecord.COUNT_TOTAL] else null
                    val d = if (distance in granted) client.aggregate(AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL),range))[DistanceRecord.DISTANCE_TOTAL]?.inKilometers else null
                    val z = if (sleep in granted) client.aggregate(AggregateRequest(setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL),range))[SleepSessionRecord.SLEEP_DURATION_TOTAL]?.toMinutes() else null
                    var w: WeightRecord? = null
                    if (weight in granted) {
                        var token: String? = null
                        do {
                            val response = client.readRecords(ReadRecordsRequest(WeightRecord::class,range,pageToken=token))
                            for (r in response.records) if (w == null || r.time > w!!.time) w = r
                            token = response.pageToken
                        } while (token != null)
                    }
                    val kg = w?.weight?.inKilograms
                    if (s == null && d == null && z == null && kg == null) continue
                    row.put("steps",s ?: JSONObject.NULL)
                    row.put("distanceKm",d?.let { (it*1000).roundToInt()/1000.0 } ?: JSONObject.NULL)
                    row.put("sleepMinutes",z ?: JSONObject.NULL)
                    row.put("weightKg",kg?.let { (it*100).roundToInt()/100.0 } ?: JSONObject.NULL)
                    result.put(row)
                }
                if (result.length()==0) { output.text = "공유된 데이터 없음. 삼성 헬스의 Health Connect 공유 상태를 확인하세요."; return@launch }
                json = result.toString()
                output.text = "${result.length()}일 기록을 읽었습니다. 수면은 달력 날짜 경계로 집계됩니다.\n" + result.toString(2)
                copy.isEnabled = true
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                output.text = "읽기 실패: " + (e.message ?: e.javaClass.simpleName)
            } finally { read.isEnabled = true }
        }
    }
}
class PrivacyActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(TextView(this).apply { setPadding(32,80,32,32); text = "개인용 Daily Routine 보조 앱입니다. 허용된 걸음, 거리, 수면, 체중 데이터만 읽습니다. 앱은 인터넷 권한이 없으며 데이터를 저장하거나 자동 전송하지 않습니다. 복사 버튼을 누르면 기기의 클립보드에 건강 요약을 넣습니다. 권한은 Health Connect에서 언제든 철회할 수 있습니다." })
    }
}
