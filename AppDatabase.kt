package com.azimbhai.myaiagent.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "ai_reply_history")
data class AiReplyHistoryEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sender: String,
    val sourceApp: String,
    val aiReplyText: String,
    val detectedLanguage: String,
    val replyCount: Int,
    val status: String,
    val createdAtEpochMs: Long = System.currentTimeMillis()
)

@Entity(tableName = "sender_reply_limits")
data class SenderReplyLimitEntity(
    @PrimaryKey val sessionKey: String,
    val replyCount: Int,
    val updatedAtEpochMs: Long = System.currentTimeMillis()
)

@Entity(tableName = "memories")
data class MemoryEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val content: String,
    val category: String = "general",
    val createdAtEpochMs: Long = System.currentTimeMillis()
)

@Dao
interface MessageHistoryDao {
    @Query("SELECT * FROM ai_reply_history ORDER BY createdAtEpochMs DESC LIMIT 100")
    fun observeHistory(): Flow<List<AiReplyHistoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertHistory(entry: AiReplyHistoryEntity)

    @Query("DELETE FROM ai_reply_history")
    suspend fun clearHistory()

    @Query("SELECT replyCount FROM sender_reply_limits WHERE sessionKey = :sessionKey LIMIT 1")
    suspend fun getReplyCount(sessionKey: String): Int?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveReplyCount(limit: SenderReplyLimitEntity)
}

@Dao
interface MemoryDao {
    @Query("SELECT * FROM memories ORDER BY createdAtEpochMs DESC")
    fun observeMemories(): Flow<List<MemoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMemory(memory: MemoryEntity)

    @Query("DELETE FROM memories WHERE id = :id")
    suspend fun deleteMemory(id: Long)
}

@Database(
    entities = [
        AiReplyHistoryEntity::class,
        SenderReplyLimitEntity::class,
        MemoryEntity::class
    ],
    version = 1,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun messageHistoryDao(): MessageHistoryDao
    abstract fun memoryDao(): MemoryDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        // Future schema updates should increment @Database version and register Migration(1, 2) here.
        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "my_ai_agent.db"
                ).fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
