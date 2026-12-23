use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use lopdf::{Document, Object, ObjectId};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

/// Upper bound on returned search hits so RAM stays predictable on huge PDFs.
const MAX_SEARCH_RESULTS: usize = 500;
/// Maximum PDF file size accepted for direct base64 IPC transfer (256 MB).
const MAX_PDF_READ_BYTES: u64 = 256 * 1024 * 1024;

/// Payload compatible with the existing frontend `ElectronOpenPdfPayload`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfFilePayload {
    pub file_path: String,
    pub file_name: String,
    /// Base64-encoded bytes for fast, compact JSON serialization over Tauri IPC.
    /// The Tauri `initialization_script` decodes this into a `Uint8Array` for `window.electronAPI`.
    pub bytes_base64: String,
    pub file_size_bytes: u64,
}

/// Mirrors `DocumentProperties` in `src/components/PropertiesModal.tsx`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentProperties {
    pub file_name: String,
    pub file_size_bytes: u64,
    pub num_pages: u32,
    pub page_width_pt: f64,
    pub page_height_pt: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subject: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creator: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub producer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdf_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creation_date: Option<String>,
}

/// Mirrors `OutlineNode` in `src/components/Sidebar.tsx`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlineNode {
    pub title: String,
    pub page_number: Option<u32>,
    pub items: Vec<OutlineNode>,
}

/// Mirrors `SearchSnippetResult` in `src/components/Sidebar.tsx`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSnippetResult {
    pub index: usize,
    pub page_number: u32,
    pub before: String,
    pub match_text: String,
    pub after: String,
}

/// Validates that a path resolves to an existing regular `.pdf` file.
pub fn validate_pdf_path(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("Empty PDF path".to_string());
    }
    let path = Path::new(trimmed);
    let canonical = fs::canonicalize(path)
        .map_err(|e| format!("Unable to access file '{}': {}", trimmed, e))?;
    if !canonical.is_file() {
        return Err(format!("Path is not a file: '{}'", canonical.display()));
    }
    let is_pdf = canonical
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !is_pdf {
        return Err("Only .pdf files are supported".to_string());
    }
    Ok(canonical)
}

/// Validates an output path for PDF write operations (must end with `.pdf`).
pub fn validate_output_pdf_path(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("Empty output path".to_string());
    }
    let path = PathBuf::from(trimmed);
    let is_pdf = path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !is_pdf {
        return Err("Output path must end with .pdf".to_string());
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            return Err(format!("Output directory does not exist: {}", parent.display()));
        }
    }
    Ok(path)
}

/// Reads raw PDF bytes safely from disk and encodes for IPC transfer.
pub fn read_pdf_payload(raw_path: &str) -> Result<PdfFilePayload, String> {
    let canonical = validate_pdf_path(raw_path)?;
    let meta = fs::metadata(&canonical).map_err(|e| format!("Failed reading file metadata: {}", e))?;
    let size = meta.len();
    if size > MAX_PDF_READ_BYTES {
        return Err(format!(
            "PDF exceeds direct transfer limit ({} MB > 256 MB)",
            size / (1024 * 1024)
        ));
    }

    let bytes = fs::read(&canonical).map_err(|e| format!("Failed reading PDF bytes: {}", e))?;
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();

    Ok(PdfFilePayload {
        file_path: canonical.to_string_lossy().to_string(),
        file_name,
        bytes_base64: BASE64.encode(&bytes),
        file_size_bytes: size,
    })
}

/// Extracts document metadata, page count, and first-page MediaBox dimensions using `lopdf`.
pub fn parse_pdf_metadata(raw_path: &str) -> Result<DocumentProperties, String> {
    let canonical = validate_pdf_path(raw_path)?;
    let file_size_bytes = fs::metadata(&canonical).map(|m| m.len()).unwrap_or(0);
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();

    let doc = Document::load(&canonical).map_err(|e| format!("Failed to parse PDF: {}", e))?;
    let pages = doc.get_pages();
    let num_pages = pages.len() as u32;
    let (page_width_pt, page_height_pt) = pages
        .values()
        .next()
        .and_then(|page_id| extract_media_box(&doc, *page_id))
        .unwrap_or((595.0, 842.0));

    let (mut title, mut author, mut subject, mut creator, mut producer, mut creation_date) =
        (None, None, None, None, None, None);

    if let Ok(info_obj) = doc.trailer.get(b"Info") {
        let info_dict = match info_obj {
            Object::Reference(id) => doc.get_dictionary(*id).ok(),
            Object::Dictionary(d) => Some(d),
            _ => None,
        };
        if let Some(dict) = info_dict {
            title = get_dict_string(dict, b"Title");
            author = get_dict_string(dict, b"Author");
            subject = get_dict_string(dict, b"Subject");
            creator = get_dict_string(dict, b"Creator");
            producer = get_dict_string(dict, b"Producer");
            creation_date = get_dict_string(dict, b"CreationDate");
        }
    }

    Ok(DocumentProperties {
        file_name,
        file_size_bytes,
        num_pages,
        page_width_pt,
        page_height_pt,
        title,
        author,
        subject,
        creator,
        producer,
        pdf_version: Some(doc.version.clone()),
        creation_date,
    })
}

/// Parses the PDF `/Outlines` tree into `OutlineNode` entries matching the sidebar UI.
pub fn parse_pdf_outline(raw_path: &str) -> Result<Vec<OutlineNode>, String> {
    let canonical = validate_pdf_path(raw_path)?;
    let doc = Document::load(&canonical).map_err(|e| format!("Failed to parse PDF: {}", e))?;

    let catalog = doc
        .catalog()
        .map_err(|e| format!("Missing PDF catalog: {}", e))?;
    let outlines_ref = match catalog.get(b"Outlines") {
        Ok(Object::Reference(id)) => *id,
        _ => return Ok(Vec::new()),
    };
    let outlines_dict = match doc.get_dictionary(outlines_ref) {
        Ok(d) => d,
        Err(_) => return Ok(Vec::new()),
    };
    let first_id = match outlines_dict.get(b"First") {
        Ok(Object::Reference(id)) => *id,
        _ => return Ok(Vec::new()),
    };

    // Build ObjectId -> 1-based page number lookup table once for O(1) resolution
    let page_lookup: HashMap<ObjectId, u32> = doc
        .get_pages()
        .into_iter()
        .map(|(page_num, obj_id)| (obj_id, page_num))
        .collect();

    Ok(walk_outline_siblings(&doc, first_id, &page_lookup, 0))
}

fn walk_outline_siblings(
    doc: &Document,
    first_id: ObjectId,
    page_lookup: &HashMap<ObjectId, u32>,
    depth: usize,
) -> Vec<OutlineNode> {
    const MAX_OUTLINE_DEPTH: usize = 16;
    const MAX_OUTLINE_ITEMS: usize = 2000;

    if depth > MAX_OUTLINE_DEPTH {
        return Vec::new();
    }

    let mut nodes = Vec::new();
    let mut current = Some(first_id);
    let mut guard = 0usize;

    while let Some(id) = current {
        if guard >= MAX_OUTLINE_ITEMS {
            break;
        }
        guard += 1;

        let dict = match doc.get_dictionary(id) {
            Ok(d) => d,
            Err(_) => break,
        };

        let title = get_dict_string(dict, b"Title").unwrap_or_else(|| "Untitled".to_string());
        let page_number = resolve_outline_page(doc, dict, page_lookup);
        let items = match dict.get(b"First") {
            Ok(Object::Reference(child_id)) => {
                walk_outline_siblings(doc, *child_id, page_lookup, depth + 1)
            }
            _ => Vec::new(),
        };

        nodes.push(OutlineNode {
            title,
            page_number,
            items,
        });

        current = match dict.get(b"Next") {
            Ok(Object::Reference(next_id)) => Some(*next_id),
            _ => None,
        };
    }

    nodes
}

fn resolve_outline_page(
    doc: &Document,
    dict: &lopdf::Dictionary,
    page_lookup: &HashMap<ObjectId, u32>,
) -> Option<u32> {
    // Direct /Dest array: [page_ref, /XYZ, ...]
    if let Ok(dest) = dict.get(b"Dest") {
        if let Some(page) = resolve_dest_object(doc, dest, page_lookup) {
            return Some(page);
        }
    }
    // Action /A << /S /GoTo /D [...] >>
    if let Ok(action_obj) = dict.get(b"A") {
        let action_dict = match action_obj {
            Object::Reference(id) => doc.get_dictionary(*id).ok(),
            Object::Dictionary(d) => Some(d),
            _ => None,
        };
        if let Some(action) = action_dict {
            if let Ok(dest) = action.get(b"D") {
                if let Some(page) = resolve_dest_object(doc, dest, page_lookup) {
                    return Some(page);
                }
            }
        }
    }
    None
}

fn resolve_dest_object(
    doc: &Document,
    obj: &Object,
    page_lookup: &HashMap<ObjectId, u32>,
) -> Option<u32> {
    let arr = match obj {
        Object::Array(a) => Some(a),
        Object::Reference(id) => doc.get_object(*id).ok().and_then(|o| o.as_array().ok()),
        _ => None,
    }?;
    if let Some(Object::Reference(page_id)) = arr.first() {
        return page_lookup.get(page_id).copied();
    }
    None
}

/// Extracts plain text for a single 1-based page without allocating bitmaps.
pub fn extract_page_text(raw_path: &str, page_number: u32) -> Result<String, String> {
    let canonical = validate_pdf_path(raw_path)?;
    let doc = Document::load(&canonical).map_err(|e| format!("Failed to parse PDF: {}", e))?;
    if page_number == 0 || page_number > doc.get_pages().len() as u32 {
        return Err(format!("Page number {} out of range", page_number));
    }
    doc.extract_text(&[page_number])
        .map_err(|e| format!("Failed to extract text from page {}: {}", page_number, e))
}

/// Streams page-by-page text search in Rust, keeping memory low even on large PDFs.
pub fn search_pdf_text(
    raw_path: &str,
    query: &str,
    case_sensitive: bool,
    max_results: Option<usize>,
) -> Result<Vec<SearchSnippetResult>, String> {
    let needle_raw = query.trim();
    if needle_raw.is_empty() {
        return Ok(Vec::new());
    }
    let limit = max_results.unwrap_or(MAX_SEARCH_RESULTS).min(MAX_SEARCH_RESULTS);
    let canonical = validate_pdf_path(raw_path)?;
    let doc = Document::load(&canonical).map_err(|e| format!("Failed to parse PDF: {}", e))?;
    let pages = doc.get_pages();

    let needle = if case_sensitive {
        needle_raw.to_string()
    } else {
        needle_raw.to_lowercase()
    };

    let mut results = Vec::new();
    for page_num in pages.keys().copied() {
        if results.len() >= limit {
            break;
        }
        let text = match doc.extract_text(&[page_num]) {
            Ok(t) => t,
            Err(_) => continue,
        };
        let normalized = text.replace(['\r', '\n'], " ");
        let haystack = if case_sensitive {
            normalized.clone()
        } else {
            normalized.to_lowercase()
        };

        let mut search_from = 0usize;
        while results.len() < limit {
            let Some(rel_pos) = haystack[search_from..].find(&needle) else {
                break;
            };
            let start = search_from + rel_pos;
            let end = (start + needle.len()).min(normalized.len());

            let before_start = clamp_char_boundary_left(&normalized, start.saturating_sub(36));
            let after_end = clamp_char_boundary_right(&normalized, (end + 36).min(normalized.len()));

            let before = normalized[before_start..start].trim_start().to_string();
            let match_text = if start <= normalized.len() && end <= normalized.len() && start <= end {
                normalized[start..end].to_string()
            } else {
                needle_raw.to_string()
            };
            let after = normalized[end..after_end].trim_end().to_string();

            results.push(SearchSnippetResult {
                index: results.len(),
                page_number: page_num,
                before,
                match_text,
                after,
            });

            search_from = end.max(start + 1);
            if search_from >= haystack.len() {
                break;
            }
        }
    }

    Ok(results)
}

/// Removes the specified 1-based pages from a PDF and saves to `output_path`.
pub fn delete_pdf_pages(
    input_path: &str,
    pages_to_delete: &[u32],
    output_path: &str,
) -> Result<u32, String> {
    if pages_to_delete.is_empty() {
        return Err("No pages specified for deletion".to_string());
    }
    let src = validate_pdf_path(input_path)?;
    let dst = validate_output_pdf_path(output_path)?;
    let mut doc = Document::load(&src).map_err(|e| format!("Failed to load PDF: {}", e))?;
    doc.delete_pages(pages_to_delete);
    doc.prune_objects();
    let remaining = doc.get_pages().len() as u32;
    doc.save(&dst)
        .map_err(|e| format!("Failed to save PDF: {}", e))?;
    Ok(remaining)
}

/// Extracts a subset of 1-based pages into a new PDF at `output_path`.
pub fn split_pdf(
    input_path: &str,
    keep_pages: &[u32],
    output_path: &str,
) -> Result<u32, String> {
    if keep_pages.is_empty() {
        return Err("Select at least one page to extract".to_string());
    }
    let src = validate_pdf_path(input_path)?;
    let dst = validate_output_pdf_path(output_path)?;
    let mut doc = Document::load(&src).map_err(|e| format!("Failed to load PDF: {}", e))?;

    let to_delete: Vec<u32> = doc
        .get_pages()
        .keys()
        .copied()
        .filter(|p| !keep_pages.contains(p))
        .collect();
    doc.delete_pages(&to_delete);
    doc.prune_objects();
    let remaining = doc.get_pages().len() as u32;
    doc.save(&dst)
        .map_err(|e| format!("Failed to save split PDF: {}", e))?;
    Ok(remaining)
}

/// Rotates specified 1-based pages (or all pages if empty) by `delta_degrees` (multiple of 90).
pub fn rotate_pdf_pages(
    input_path: &str,
    target_pages: &[u32],
    delta_degrees: i32,
    output_path: &str,
) -> Result<u32, String> {
    if delta_degrees % 90 != 0 {
        return Err("Rotation delta must be a multiple of 90 degrees".to_string());
    }
    let src = validate_pdf_path(input_path)?;
    let dst = validate_output_pdf_path(output_path)?;
    let mut doc = Document::load(&src).map_err(|e| format!("Failed to load PDF: {}", e))?;
    let pages = doc.get_pages();
    let mut updated = 0u32;

    for (page_num, page_id) in pages {
        if !target_pages.is_empty() && !target_pages.contains(&page_num) {
            continue;
        }
        if let Ok(dict) = doc.get_dictionary_mut(page_id) {
            let current = dict
                .get(b"Rotate")
                .ok()
                .and_then(|o| o.as_i64().ok())
                .unwrap_or(0) as i32;
            let next = ((current + delta_degrees) % 360 + 360) % 360;
            dict.set("Rotate", Object::Integer(next as i64));
            updated += 1;
        }
    }

    doc.save(&dst)
        .map_err(|e| format!("Failed to save rotated PDF: {}", e))?;
    Ok(updated)
}

/// Merges multiple PDF files into a single output document using `lopdf`.
pub fn merge_pdfs(input_paths: &[String], output_path: &str) -> Result<u32, String> {
    if input_paths.len() < 2 {
        return Err("Provide at least two PDF files to merge".to_string());
    }
    let dst = validate_output_pdf_path(output_path)?;

    let mut max_id = 1;
    let mut documents_pages: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut documents_objects: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut merged = Document::with_version("1.5");

    for raw in input_paths {
        let canonical = validate_pdf_path(raw)?;
        let mut doc = Document::load(&canonical)
            .map_err(|e| format!("Failed to load '{}': {}", canonical.display(), e))?;
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;

        for (_, object_id) in doc.get_pages() {
            if let Ok(obj) = doc.get_object(object_id) {
                documents_pages.insert(object_id, obj.clone());
            }
        }
        documents_objects.extend(doc.objects);
    }

    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects {
        match object.type_name().unwrap_or("") {
            "Catalog" => {
                if catalog_object.is_none() {
                    catalog_object = Some((object_id, object));
                }
            }
            "Pages" => {
                if let Ok(dictionary) = object.as_dictionary() {
                    let mut dictionary = dictionary.clone();
                    if let Some((_, ref existing)) = pages_object {
                        if let Ok(old_dict) = existing.as_dictionary() {
                            dictionary.extend(old_dict);
                        }
                    }
                    pages_object = Some((
                        pages_object.map(|(id, _)| id).unwrap_or(object_id),
                        Object::Dictionary(dictionary),
                    ));
                }
            }
            "Page" | "Outlines" | "Outline" => {}
            _ => {
                merged.objects.insert(object_id, object);
            }
        }
    }

    let (pages_id, pages_obj) = pages_object.ok_or_else(|| "Pages root not found".to_string())?;
    let (catalog_id, catalog_obj) =
        catalog_object.ok_or_else(|| "Catalog root not found".to_string())?;

    for (object_id, object) in &documents_pages {
        if let Ok(mut dict) = object.as_dictionary().cloned() {
            dict.set("Parent", pages_id);
            merged.objects.insert(*object_id, Object::Dictionary(dict));
        }
    }

    if let Ok(mut dict) = pages_obj.as_dictionary().cloned() {
        dict.set("Count", documents_pages.len() as u32);
        dict.set(
            "Kids",
            documents_pages
                .keys()
                .map(|&id| Object::Reference(id))
                .collect::<Vec<_>>(),
        );
        merged.objects.insert(pages_id, Object::Dictionary(dict));
    }

    if let Ok(mut dict) = catalog_obj.as_dictionary().cloned() {
        dict.set("Pages", pages_id);
        dict.remove(b"Outlines");
        merged.objects.insert(catalog_id, Object::Dictionary(dict));
    }

    merged.trailer.set("Root", catalog_id);
    merged.max_id = merged.objects.len() as u32 + max_id;
    merged.renumber_objects();
    merged.adjust_zero_pages();

    let total_pages = documents_pages.len() as u32;
    merged
        .save(&dst)
        .map_err(|e| format!("Failed saving merged PDF: {}", e))?;
    Ok(total_pages)
}

/// Optional native PDFium thumbnail renderer.
/// Only compiled when building with `--features pdfium` and shipping `pdfium.dll`.
#[cfg(feature = "pdfium")]
pub fn render_thumbnail_png_pdfium(
    raw_path: &str,
    page_number: u32,
    target_width_px: i32,
) -> Result<String, String> {
    use pdfium_render::prelude::*;

    let canonical = validate_pdf_path(raw_path)?;
    let pdfium = Pdfium::default();
    let document = pdfium
        .load_pdf_from_file(&canonical, None)
        .map_err(|e| format!("PDFium failed to load file: {}", e))?;
    let idx = page_number.saturating_sub(1) as u16;
    let page = document
        .pages()
        .get(idx)
        .map_err(|e| format!("PDFium page {} not found: {}", page_number, e))?;
    let bitmap = page
        .render_with_config(
            &PdfRenderConfig::new()
                .set_target_width(target_width_px.clamp(64, 1024))
                .render_form_data(false),
        )
        .map_err(|e| format!("PDFium render failed: {}", e))?;

    let mut png_bytes = Vec::new();
    bitmap
        .as_image()
        .write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
        .map_err(|e| format!("PNG encode failed: {}", e))?;
    Ok(BASE64.encode(png_bytes))
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn extract_media_box(doc: &Document, page_id: ObjectId) -> Option<(f64, f64)> {
    let mut current_id = Some(page_id);
    for _ in 0..8 {
        let dict = doc.get_dictionary(current_id?).ok()?;
        if let Ok(mb) = dict.get(b"MediaBox") {
            let arr = match mb {
                Object::Array(a) => Some(a),
                Object::Reference(id) => doc.get_object(*id).ok().and_then(|o| o.as_array().ok()),
                _ => None,
            }?;
            if arr.len() == 4 {
                let x0 = object_as_f64(&arr[0])?;
                let y0 = object_as_f64(&arr[1])?;
                let x1 = object_as_f64(&arr[2])?;
                let y1 = object_as_f64(&arr[3])?;
                return Some(((x1 - x0).abs(), (y1 - y0).abs()));
            }
        }
        current_id = dict.get(b"Parent").ok().and_then(|o| o.as_reference().ok());
    }
    None
}

fn object_as_f64(obj: &Object) -> Option<f64> {
    match obj {
        Object::Real(v) => Some(*v as f64),
        Object::Integer(v) => Some(*v as f64),
        _ => None,
    }
}

fn get_dict_string(dict: &lopdf::Dictionary, key: &[u8]) -> Option<String> {
    let obj = dict.get(key).ok()?;
    let bytes = obj.as_str().ok()?;
    decode_pdf_string(bytes)
}

fn decode_pdf_string(bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() {
        return None;
    }
    let decoded = if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        // UTF-16BE with BOM
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&units)
    } else if bytes.len() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF {
        String::from_utf8_lossy(&bytes[3..]).to_string()
    } else {
        bytes.iter().map(|&b| b as char).collect()
    };
    let trimmed = decoded.trim().to_string();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

fn clamp_char_boundary_left(s: &str, mut idx: usize) -> usize {
    idx = idx.min(s.len());
    while idx > 0 && !s.is_char_boundary(idx) {
        idx -= 1;
    }
    idx
}

fn clamp_char_boundary_right(s: &str, mut idx: usize) -> usize {
    idx = idx.min(s.len());
    while idx < s.len() && !s.is_char_boundary(idx) {
        idx += 1;
    }
    idx
}
