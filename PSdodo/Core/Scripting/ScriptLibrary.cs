using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;

namespace PsExporter.Core.Scripting;

/// <summary>
/// 从嵌入资源加载内置脚本（.jsx 走 ExtendScript，.psjs 走 UXP）
/// </summary>
public static class ScriptLibrary
{
    private const string ResourcePrefix = "PsExporter.Resources.Scripts.";
    private static readonly Assembly _asm = typeof(ScriptLibrary).Assembly;

    // 支持的扩展名（按优先级）：.psjs 优先（UXP），.jsx 兜底（ExtendScript）
    private static readonly string[] _extensions = { ".psjs", ".jsx" };
    private static readonly ConcurrentDictionary<string, string> _cache = new(StringComparer.Ordinal);

    /// <summary>读取脚本原文（未注入参数）</summary>
    public static string GetScript(string logicalName) => _cache.GetOrAdd(logicalName, LoadScript);

    /// <summary>强制读取 ExtendScript（.jsx）原文，供不支持 UXP 的旧版 Photoshop 使用</summary>
    public static string GetExtendScript(string logicalName)
        => _cache.GetOrAdd("jsx:" + logicalName, _ => LoadScriptWithExtensions(logicalName, new[] { ".jsx" }, isExtendScript: true));

    private static string LoadScript(string logicalName)
        => LoadScriptWithExtensions(logicalName, _extensions, isExtendScript: false);

    private static string LoadScriptWithExtensions(string logicalName, string[] extensions, bool isExtendScript)
    {
        // 先按扩展名逐个尝试精确匹配
        foreach (var ext in extensions)
        {
            var resName = ResourcePrefix + logicalName.Replace('/', '.') + ext;
            var stream = _asm.GetManifestResourceStream(resName);
            if (stream is not null)
            {
                using var reader = new StreamReader(stream);
                var raw = reader.ReadToEnd();
                return ext == ".jsx" || isExtendScript
                    ? ComposeExtendScriptHelpers(logicalName, raw)
                    : ComposeHelpers(logicalName, raw);
            }
        }

        // 兜底：枚举所有资源名，按后缀匹配
        foreach (var ext in extensions)
        {
            var suffix = "." + logicalName.Replace('/', '.') + ext;
            var all = _asm.GetManifestResourceNames();
            var match = Array.Find(all, n => n.EndsWith(suffix, StringComparison.Ordinal));
            if (match is not null)
            {
                var stream = _asm.GetManifestResourceStream(match);
                if (stream is not null)
                {
                    using var reader = new StreamReader(stream);
                    var raw = reader.ReadToEnd();
                    return ext == ".jsx" || isExtendScript
                        ? ComposeExtendScriptHelpers(logicalName, raw)
                        : ComposeHelpers(logicalName, raw);
                }
            }
        }

        throw new InvalidOperationException(
            $"找不到嵌入脚本资源: {logicalName}。可用资源: {string.Join(", ", _asm.GetManifestResourceNames())}");
    }

    private static string ComposeExtendScriptHelpers(string logicalName, string script)
    {
        if (logicalName is ScriptNames.ExportQuick or ScriptNames.ExportAllArtboards
            or ScriptNames.ExportSelectedArtboards or ScriptNames.ExportLayers or "export/slices")
            return GetExtendScript("export/extendscript_helpers") + "\n" + script;
        return script;
    }

    private static string ComposeHelpers(string logicalName, string script)
    {
        if (logicalName == ScriptNames.ExportLayerBatch)
            script = GetScript("export/layer_targets") + "\n" + script;
        if (logicalName is ScriptNames.ExportLayerBatch or ScriptNames.ExportSlices
            or ScriptNames.ExportQuick or ScriptNames.ExportAllArtboards or ScriptNames.ExportSelectedArtboards)
            script = GetScript("export/export_names") + "\n" + script;
        return script;
    }

    /// <summary>正则提取脚本中所有 {{NAME}} 占位符（去重）</summary>
    public static IReadOnlyCollection<string> ExtractPlaceholders(string script)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        var rx = new Regex(@"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}");
        foreach (Match m in rx.Matches(script))
            set.Add(m.Groups[1].Value);
        return set;
    }
}
