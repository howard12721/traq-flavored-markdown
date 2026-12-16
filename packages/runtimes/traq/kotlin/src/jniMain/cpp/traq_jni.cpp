#include <cstring>
#include <jni.h>
#include "traq_markdown.h"

// IntelliJ's KMP plugin sometimes parses this file without the JNI include paths from Gradle.
#if defined(__JETBRAINS_IDE__) && !defined(JNIEXPORT)
#define JNIEXPORT
#define JNICALL
#endif

namespace {

// Release the native allocation even when the VM fails to allocate or copy.
jbyteArray copyReply(JNIEnv *env, TfmBuffer reply) {
    jbyteArray bytes = nullptr;
    if (reply.data && reply.len > 0 && reply.len <= INT32_MAX) {
        const auto size = static_cast<jsize>(reply.len);
        bytes = env->NewByteArray(size);
        if (bytes) {
            env->SetByteArrayRegion(bytes, 0, size, reinterpret_cast<const jbyte *>(reply.data));
        }
    } else {
        jclass error = env->FindClass("java/lang/IllegalStateException");
        if (error) env->ThrowNew(error, "Invalid traQ Markdown buffer");
    }
    tfm_buffer_free(reply);
    return bytes;
}

template <typename Call>
jbyteArray invoke(JNIEnv *env, jbyteArray input, Call call) {
    const jsize size = input ? env->GetArrayLength(input) : 0;
    jbyte *bytes = size ? env->GetByteArrayElements(input, nullptr) : nullptr;
    if (size && !bytes) return nullptr;
    const TfmBuffer reply = call(reinterpret_cast<const uint8_t *>(bytes), static_cast<size_t>(size));
    if (bytes) env->ReleaseByteArrayElements(input, bytes, JNI_ABORT);
    return copyReply(env, reply);
}

template <typename T>
jbyteArray create(JNIEnv *env, jbyteArray input, jlongArray out,
                  TfmBuffer (*open)(const uint8_t *, size_t, T **), void (*release)(T *)) {
    T *handle = nullptr;
    auto reply = invoke(env, input, [&](const uint8_t *bytes, size_t size) {
        return open(bytes, size, &handle);
    });
    if (handle) {
        if (!env->ExceptionCheck()) {
            const auto address = reinterpret_cast<jlong>(handle);
            env->SetLongArrayRegion(out, 0, 1, &address);
        }
        // Kotlin owns the handle only once both the result and address reach it.
        if (env->ExceptionCheck()) release(handle);
    }
    return reply;
}

using Parse = TfmBuffer (*)(const TfmParser *, const uint8_t *, size_t, uint32_t);

jbyteArray parseInput(JNIEnv *env, jlong handle, jbyteArray input, jboolean inlines, Parse operation) {
    return invoke(env, input, [&](const uint8_t *bytes, size_t size) {
        return operation(reinterpret_cast<TfmParser *>(handle), bytes, size,
                         inlines ? TFM_MODE_INLINE : TFM_MODE_DOCUMENT);
    });
}

} // namespace

#define JNI(name) Java_jp_traq_markdown_runtime_traq_Jni_##name

extern "C" {

JNIEXPORT jboolean JNICALL JNI(abiMatches)(JNIEnv *, jobject) {
    const char *id = tfm_abi_id();
    return id && std::strcmp(id, TFM_ABI_ID) == 0 ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jbyteArray JNICALL JNI(contract)(JNIEnv *env, jobject) {
    return copyReply(env, tfm_contract());
}

JNIEXPORT jbyteArray JNICALL JNI(createParser)(JNIEnv *env, jobject, jbyteArray input, jlongArray out) {
    return create(env, input, out, tfm_parser_create, tfm_parser_free);
}

JNIEXPORT void JNICALL JNI(freeParser)(JNIEnv *, jobject, jlong handle) {
    tfm_parser_free(reinterpret_cast<TfmParser *>(handle));
}

JNIEXPORT jbyteArray JNICALL JNI(parse)(JNIEnv *env, jobject, jlong handle, jbyteArray input, jboolean inlines) {
    return parseInput(env, handle, input, inlines, tfm_parse);
}

JNIEXPORT jbyteArray JNICALL JNI(parseWithSyntax)(JNIEnv *env, jobject, jlong handle, jbyteArray input, jboolean inlines) {
    return parseInput(env, handle, input, inlines, tfm_parse_with_syntax);
}

JNIEXPORT jbyteArray JNICALL JNI(project)(JNIEnv *env, jobject, jlong handle, jbyteArray input, jboolean inlines) {
    return parseInput(env, handle, input, inlines, tfm_project_document);
}

JNIEXPORT jbyteArray JNICALL JNI(createExtractor)(JNIEnv *env, jobject, jbyteArray input, jlongArray out) {
    return create(env, input, out, tfm_extractor_create, tfm_extractor_free);
}

JNIEXPORT void JNICALL JNI(freeExtractor)(JNIEnv *, jobject, jlong handle) {
    tfm_extractor_free(reinterpret_cast<TfmExtractor *>(handle));
}

JNIEXPORT jbyteArray JNICALL JNI(extract)(JNIEnv *env, jobject, jlong handle, jbyteArray input) {
    return invoke(env, input, [&](const uint8_t *bytes, size_t size) {
        return tfm_extract(reinterpret_cast<TfmExtractor *>(handle), bytes, size);
    });
}

JNIEXPORT jbyteArray JNICALL JNI(createRenderer)(JNIEnv *env, jobject, jbyteArray input, jlongArray out) {
    return create(env, input, out, tfm_renderer_create, tfm_renderer_free);
}

JNIEXPORT void JNICALL JNI(freeRenderer)(JNIEnv *, jobject, jlong handle) {
    tfm_renderer_free(reinterpret_cast<TfmRenderer *>(handle));
}

JNIEXPORT jbyteArray JNICALL JNI(render)(JNIEnv *env, jobject, jlong handle, jbyteArray input) {
    return invoke(env, input, [&](const uint8_t *bytes, size_t size) {
        return tfm_render(reinterpret_cast<TfmRenderer *>(handle), bytes, size);
    });
}

} // extern "C"
