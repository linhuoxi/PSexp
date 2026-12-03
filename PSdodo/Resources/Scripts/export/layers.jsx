#target photoshop
// 图层批量导出（ExtendScript 兼容版，对齐 layer_batch.psjs + layer_targets.psjs）
// 支持：画布合成（RECURSIVE=false）与图层素材（RECURSIVE=true），以及全部/选中（SELECTED_ONLY）。
// 占位符: {{EXPORT_PATH}} {{FORMAT}} {{QUALITY}} {{RENAME}} {{IMAGE_NAME}} {{WITH_DOC_NAME}} {{RECURSIVE}} {{SELECTED_ONLY}}
function exportLayers() {
    var exportPath = '{{EXPORT_PATH}}';
    var format = '{{FORMAT}}'.toLowerCase();
    var quality = {{QUALITY}};
    var rename = {{RENAME}};
    var imageName = '{{IMAGE_NAME}}';
    var withDocName = {{WITH_DOC_NAME}};
    var recursive = {{RECURSIVE}};
    var selectedOnly = {{SELECTED_ONLY}};

    function arrayContains(arr, val) {
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] === val) return true;
        }
        return false;
    }

    function hasAnyInMap(arr, mapObj) {
        for (var i = 0; i < arr.length; i++) {
            if (mapObj[arr[i]]) return true;
        }
        return false;
    }

    function collectNodes(doc, topLevelOnly) {
        var nodes = [];
        function visit(items, parents, excluded) {
            for (var i = 0; i < items.length; i++) {
                var layer = items[i];
                var blocked = excluded || /^排除/.test(layer.name);
                var isGroup = (layer.typename === 'LayerSet');
                var isBg = psxIsBackgroundLayer(layer);
                var id = layer.id;
                if (topLevelOnly) {
                    nodes.push({ layer: layer, id: id, name: layer.name, parents: parents, blocked: blocked, group: isGroup, isBg: isBg });
                    continue;
                }
                var hasChildren = isGroup && layer.layers && layer.layers.length > 0;
                nodes.push({ layer: layer, id: id, name: layer.name, parents: parents, blocked: blocked, group: isGroup || hasChildren, isBg: isBg });
                if (hasChildren) {
                    var nextParents = parents.concat([id]);
                    visit(layer.layers, nextParents, blocked);
                }
            }
        }
        visit(doc.layers, [], false);
        return nodes;
    }

    function resolveTargets(doc, canvas, onlySelected) {
        var nodes = collectNodes(doc, canvas && !onlySelected);
        var selectedMap = {};
        if (onlySelected) {
            var selIds = psxGetSelectedLayerIds();
            for (var s = 0; s < selIds.length; s++) selectedMap[selIds[s]] = true;
        }

        var targets = [];
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (node.blocked || node.isBg) continue;
            var match = false;
            if (canvas) {
                match = node.parents.length === 0 && (!onlySelected || !!selectedMap[node.id]);
            } else if (onlySelected) {
                match = !!selectedMap[node.id] && !hasAnyInMap(node.parents, selectedMap);
            } else {
                match = !node.group;
            }
            if (match) targets.push(node);
        }

        var skipped = [];
        if (onlySelected) {
            for (var k = 0; k < nodes.length; k++) {
                var n = nodes[k];
                if (!selectedMap[n.id]) continue;
                var reason = '';
                if (n.blocked) reason = /^排除/.test(n.name) ? '名称以“排除”开头' : '位于排除组内';
                else if (n.isBg) reason = '背景不单独导出';
                else if (canvas && n.parents.length > 0) reason = '位于组内，非最外层对象';
                if (reason) skipped.push({ name: n.name, reason: reason });
            }
        }

        var detailParts = [];
        var detailLimit = skipped.length < 3 ? skipped.length : 3;
        for (var d = 0; d < detailLimit; d++) {
            detailParts.push('“' + String(skipped[d].name).slice(0, 40) + '”（' + skipped[d].reason + '）');
        }
        var details = detailParts.join('、') + (skipped.length > 3 ? '等' : '');

        if (targets.length === 0) {
            if (onlySelected && skipped.length > 0) {
                var hasNested = false;
                var hasNonBg = false;
                for (var r = 0; r < skipped.length; r++) {
                    if (skipped[r].reason === '位于组内，非最外层对象') hasNested = true;
                    if (skipped[r].reason !== '背景不单独导出') hasNonBg = true;
                }
                var hint = hasNested
                    ? '请选择最外层图层/组，或切换“图层素材”导出组内对象。'
                    : hasNonBg
                        ? '请选择其他普通图层或组；若要独立导出排除项，请先移除该项及其父组的“排除”前缀。'
                        : '真正背景不作为独立导出对象，请选择普通图层或组。';
                throw new Error('所选对象无法导出：' + details + '。' + hint);
            }
            throw new Error(onlySelected
                ? '未选择可导出对象，请先在 Photoshop 中选择图层或组。'
                : canvas
                    ? '没有可导出的最外层图层或组；背景与排除分支不单独导出。'
                    : '没有可导出的素材图层；背景与排除分支不单独导出。');
        }

        var warning = skipped.length > 0 ? ('已跳过 ' + skipped.length + ' 个独立导出项：' + details) : '';
        return { nodes: nodes, targets: targets, warning: warning };
    }

    try {
        if (app.documents.length === 0) {
            return '{"success":false,"count":0,"error":"没有打开的文档"}';
        }

        var doc = app.activeDocument;
        var sourceDocument = psxGetExportSource(doc);
        var resolved = resolveTargets(doc, !recursive, selectedOnly);
        var sourceNodes = resolved.nodes;
        var targets = resolved.targets;
        var warning = resolved.warning;

        var docName = psxSafeName(doc.name.replace(/\.[^\.]+$/, ''), '未命名');
        var prefix = imageName ? psxSafeName(imageName, '未命名') : (withDocName ? docName : '');

        var exportedFiles = [];
        var exportedLower = {};

        function saveTarget(document, targetLayer) {
            var stem = psxSafeName((prefix ? prefix + '_' : '') + psxSafeName(targetLayer.name, '未命名'), '未命名');
            var name = stem + '.' + format;
            var outFile = new File(exportPath + name);
            if (rename) {
                var idx = 1;
                while (outFile.exists) {
                    name = stem + '_' + idx + '.' + format;
                    outFile = new File(exportPath + name);
                    idx++;
                }
            } else if (outFile.exists && !outFile.remove()) {
                throw new Error('无法覆盖同名文件: ' + outFile.fsName);
            }
            psxSaveCopy(document, outFile, format, quality);
            var key = name.toLowerCase();
            if (!exportedLower[key]) {
                exportedLower[key] = true;
                exportedFiles.push(name);
            }
        }

        if (recursive) {
            // 图层素材模式：复制一次临时分层副本，逐个隔离、裁去透明边界、保存并回滚历史状态
            var copy = null;
            var assetError = null;
            try {
                copy = doc.duplicate('PSexp 图层素材', false);
                var copyNodes = collectNodes(copy, false);
                if (copyNodes.length !== sourceNodes.length) {
                    throw new Error('临时副本的图层结构与原文档不一致');
                }
                for (var c = 0; c < copyNodes.length; c++) {
                    if (copyNodes[c].name !== sourceNodes[c].name ||
                        copyNodes[c].parents.length !== sourceNodes[c].parents.length) {
                        throw new Error('临时副本的图层结构与原文档不一致');
                    }
                }

                // 在临时副本上先解除背景层锁定，避免隐藏背景层时报错，并确保 Trim 能裁出透明区域
                for (var bg = 0; bg < copyNodes.length; bg++) {
                    if (copyNodes[bg].isBg) {
                        try { copyNodes[bg].layer.isBackgroundLayer = false; } catch (eUnlock) {}
                    }
                }

                var initialState = copy.activeHistoryState;
                var indexBySourceId = {};
                for (var m = 0; m < sourceNodes.length; m++) {
                    indexBySourceId[sourceNodes[m].id] = m;
                }
                var copyOrigVis = {};
                for (var v = 0; v < copyNodes.length; v++) {
                    copyOrigVis[copyNodes[v].id] = copyNodes[v].layer.visible;
                }

                for (var t = 0; t < targets.length; t++) {
                    var targetIndex = indexBySourceId[targets[t].id];
                    var targetNode = copyNodes[targetIndex];
                    try {
                        for (var b = copyNodes.length - 1; b >= 0; b--) {
                            var cur = copyNodes[b];
                            var shouldShow = (cur.id === targetNode.id) ||
                                arrayContains(targetNode.parents, cur.id) ||
                                (arrayContains(cur.parents, targetNode.id) && copyOrigVis[cur.id]);
                            if (cur.layer.visible !== shouldShow) {
                                cur.layer.visible = shouldShow;
                            }
                        }
                        copy.trim(TrimType.TRANSPARENT, true, true, true, true);
                        saveTarget(copy, targetNode.layer);
                    } finally {
                        copy.activeHistoryState = initialState;
                    }
                }
            } catch (errAsset) {
                assetError = errAsset;
            } finally {
                if (copy) {
                    try { copy.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {
                        if (!assetError) assetError = eClose;
                    }
                }
                try { app.activeDocument = doc; } catch (eSwitch) {}
            }
            if (assetError) throw assetError;
        } else {
            // 画布合成模式：操作原文档最外层图层可见性，保留背景与排除分支，结束恢复
            var topNodes = [];
            var origVis = {};
            var curVis = {};
            for (var nIdx = 0; nIdx < sourceNodes.length; nIdx++) {
                if (sourceNodes[nIdx].parents.length === 0) {
                    topNodes.push(sourceNodes[nIdx]);
                    origVis[sourceNodes[nIdx].id] = sourceNodes[nIdx].layer.visible;
                    curVis[sourceNodes[nIdx].id] = sourceNodes[nIdx].layer.visible;
                }
            }

            var canvasError = null;
            try {
                for (var ti = 0; ti < targets.length; ti++) {
                    var tgt = targets[ti];
                    for (var li = topNodes.length - 1; li >= 0; li--) {
                        var candidate = topNodes[li];
                        var vis = (candidate.id === tgt.id) ||
                            ((candidate.blocked || candidate.isBg) && origVis[candidate.id]);
                        if (curVis[candidate.id] !== vis) {
                            candidate.layer.visible = vis;
                            curVis[candidate.id] = vis;
                        }
                    }
                    saveTarget(doc, tgt.layer);
                }
            } catch (errCanvas) {
                canvasError = errCanvas;
            } finally {
                var restoreErrors = [];
                for (var ri = topNodes.length - 1; ri >= 0; ri--) {
                    var rec = topNodes[ri];
                    try {
                        if (curVis[rec.id] !== origVis[rec.id]) {
                            rec.layer.visible = origVis[rec.id];
                        }
                    } catch (eRest) {
                        restoreErrors.push(rec.name + ': ' + String(eRest));
                    }
                }
                if (restoreErrors.length > 0) {
                    var msg = '恢复图层可见性失败: ' + restoreErrors.join('; ');
                    canvasError = new Error((canvasError ? String(canvasError) + '; ' : '') + msg);
                }
            }
            if (canvasError) throw canvasError;
        }

        return '{"success":true,"count":' + exportedFiles.length +
            ',"files":' + psxJsonStringArray(exportedFiles) +
            ',"warning":' + psxJsonStr(warning) +
            ',"sourceDocument":' + psxSerializeSourceDoc(sourceDocument) + '}';
    } catch (e) {
        return '{"success":false,"count":0,"error":' + psxJsonStr(String(e)) + '}';
    }
}
__psx_result = exportLayers();
